/* global SPEC, MODULE */
// Lõi Apps Script v2 dùng chung cho các module (JS thuần, chạy trên Apps Script V8).
// Script chỉ đọc và ghi các trang; việc gộp do app làm. `SPEC` (mô tả trang) và `MODULE` (tên dịch vụ, menu)
// được bản dựng `scripts/build-gas.ts` ghép vào cùng tệp `.gs`.

const BACKUP_SHEET = '_Sao lưu';
const GUIDE_SHEET = 'Hướng dẫn';
const CHUNK = 40000; // một ô tối đa 50.000 ký tự
const CHUNK_MARK = '~'; // ký tự đầu mỗi phần sao lưu: phần không bao giờ bắt đầu bằng = + - @
const LOCK_MS = 20000;
const DEFAULT_TZ = 'Asia/Ho_Chi_Minh';
const EXTRA_ROWS = 30; // dòng trống kẻ sẵn để gõ tiếp
const KEY_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const FORMATS = {
  text: '@',
  longtext: '@',
  time: '@',
  weekdays: '@',
  lines: '@',
  enum: '@',
  bool: '@',
  date: 'yyyy-mm-dd',
  int: '0',
  number: 'General',
};
const EDIT_NAMES = SPEC.sheets.map(function (s) {
  return s.name;
});

// ---------- chung ----------
function ss_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}
function ensureTz_() {
  const ss = ss_();
  if (!ss.getSpreadsheetTimeZone()) ss.setSpreadsheetTimeZone(DEFAULT_TZ);
}
function tz_() {
  return ss_().getSpreadsheetTimeZone() || DEFAULT_TZ;
}
function prop_(k) {
  return PropertiesService.getScriptProperties().getProperty(k);
}
function setProp_(k, v) {
  PropertiesService.getScriptProperties().setProperty(k, String(v));
}
function isDate_(v) {
  return Object.prototype.toString.call(v) === '[object Date]';
}
function sheet_(name) {
  const ss = ss_();
  return ss.getSheetByName(name) || ss.insertSheet(name);
}
function grow_(sh, rows, cols) {
  const r0 = sh.getMaxRows();
  if (r0 < rows) sh.insertRowsAfter(r0, rows - r0);
  if (sh.getMaxColumns() < cols)
    sh.insertColumnsAfter(sh.getMaxColumns(), cols - sh.getMaxColumns());
  return r0;
}
function padRow_(r, w) {
  const o = [];
  for (let i = 0; i < w; i++) o.push(r && r[i] != null ? r[i] : '');
  return o;
}
// Chuỗi bắt đầu bằng = + - @ bị Sheets hiểu là công thức: thêm dấu nháy để giữ nguyên là chữ.
function safe_(v) {
  if (v == null) return '';
  return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v;
}
// Dấu vân tay chữ: hai hàm băm 32 bit độc lập + độ dài.
function hash_(s) {
  let h1 = 2166136261;
  let h2 = 0x9747b28c;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995);
    h2 = (h2 ^ (h2 >>> 15)) >>> 0;
  }
  return h1.toString(16) + ('00000000' + h2.toString(16)).slice(-8) + ':' + s.length;
}

// ---------- đọc ----------
// Ô → giá trị gửi app: ngày "yyyy-MM-dd" theo múi giờ của Sheet, giờ "HH:mm", số giữ nguyên, còn lại là chữ.
function cell_(v) {
  if (isDate_(v)) {
    const tz = tz_();
    if (v.getFullYear() < 1900) return Utilities.formatDate(v, tz, 'HH:mm');
    const hm = Utilities.formatDate(v, tz, 'HH:mm');
    return Utilities.formatDate(v, tz, 'yyyy-MM-dd') + (hm === '00:00' ? '' : ' ' + hm);
  }
  if (typeof v === 'number') return isFinite(v) ? v : '';
  if (typeof v === 'boolean') return v ? 'Có' : '';
  return v == null ? '' : String(v);
}
// Giữ cả dòng trống ở giữa để chỉ số dòng khớp với Sheet (app tự bỏ dòng trống).
function readTable_(name) {
  const sh = ss_().getSheetByName(name);
  if (!sh || sh.getLastRow() < 1 || sh.getLastColumn() < 1) return null;
  const vals = sh.getDataRange().getValues();
  const headers = vals[0].map(function (h) {
    return String(cell_(h));
  });
  const rows = [];
  for (let i = 1; i < vals.length; i++) rows.push(vals[i].map(cell_));
  return { headers: headers, rows: rows };
}
function names_(req) {
  const list = Array.isArray(req.names) ? req.names : EDIT_NAMES;
  return list.filter(function (n) {
    return EDIT_NAMES.indexOf(n) >= 0;
  });
}
function readTables_(names) {
  const out = {};
  names.forEach(function (n) {
    const t = readTable_(n);
    if (t) out[n] = t;
  });
  return out;
}
function digest_(tables) {
  return hash_(JSON.stringify(tables));
}

// ---------- ghi trang sửa được ----------
function colTypes_(spec, headers) {
  const byHeader = {};
  spec.cols.forEach(function (c) {
    byHeader[c.header] = c;
  });
  return headers.map(function (h) {
    return byHeader[String(h)] || { header: String(h), type: 'text' };
  });
}
function layoutSig_(cols) {
  return cols
    .map(function (c) {
      return c.header + ':' + c.type + ':' + (c.list || []).join(',');
    })
    .join('|');
}
// Định dạng và danh sách chọn cho các dòng [from, from+count): đặt lại mỗi lần ghi để ô không bị Sheets tự đổi kiểu.
function prepRows_(sh, cols, from, count) {
  if (count <= 0) return;
  const fmts = [];
  const one = cols.map(function (c) {
    return FORMATS[c.type] || '@';
  });
  for (let i = 0; i < count; i++) fmts.push(one);
  sh.getRange(from, 1, count, cols.length).setNumberFormats(fmts);
  cols.forEach(function (c, j) {
    if (!c.list || !c.list.length) return;
    const rule = SpreadsheetApp.newDataValidation()
      .requireValueInList(c.list, true)
      .setAllowInvalid(true)
      .build();
    sh.getRange(from, j + 1, count, 1).setDataValidation(rule);
  });
}
// Ô gửi lên: ngày "YYYY-MM-DD" ở cột ngày thành ngày thật; chữ chống công thức.
function outRow_(cols, r, tz) {
  return cols.map(function (c, j) {
    const v = r && r[j] != null ? r[j] : '';
    if (c.type === 'date' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
      return Utilities.parseDate(v, tz, 'yyyy-MM-dd');
    }
    return safe_(v);
  });
}
function rowKey_(r, w) {
  return padRow_(r, w)
    .map(function (x) {
      return String(x);
    })
    .join('\u0001');
}
function styleEdit_(sh, cols) {
  try {
    const w = cols.length;
    sh.getRange(1, 1, 1, w).setFontWeight('bold').setBackground('#2f6b57').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    sh.setTabColor('#e0933a');
    cols.forEach(function (c, j) {
      const tech =
        c.header === SPEC.tech.id || c.header === SPEC.tech.stamp || c.header === SPEC.tech.note;
      if (tech) sh.getRange(1, j + 1).setBackground('#7f938b');
      if (c.header === SPEC.tech.del) sh.getRange(1, j + 1).setBackground('#b4562e');
    });
  } catch {
    /* trang trí: lỗi ở đây không được làm hỏng việc đồng bộ */
  }
}
// Dựng lại cả trang: xóa giá trị, định dạng và danh sách chọn cũ (Sheet.clear() không xóa danh sách chọn).
function rebuild_(sh, cols, nRows) {
  sh.clear();
  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).clearDataValidations();
  try {
    sh.setConditionalFormatRules([]);
  } catch {
    /* bỏ qua */
  }
  grow_(sh, nRows + 1 + EXTRA_ROWS, cols.length);
  sh.getRange(1, 1, 1, cols.length).setNumberFormat('@');
  prepRows_(sh, cols, 2, sh.getMaxRows() - 1);
  styleEdit_(sh, cols);
}
function writeEdit_(spec, t, cur) {
  const existed = !!ss_().getSheetByName(spec.name);
  const sh = sheet_(spec.name);
  const headers = (t.headers || []).map(String);
  const w = headers.length;
  const cols = colTypes_(spec, headers);
  const sig = layoutSig_(cols);
  const tz = tz_();
  const rows = (t.rows || []).map(function (r) {
    return outRow_(cols, r, tz);
  });
  const sameHead =
    !!cur &&
    cur.headers.length >= w &&
    headers.every(function (h, i) {
      return cur.headers[i] === h;
    }) &&
    cur.headers.slice(w).every(function (h) {
      return h === '';
    });
  if (!existed || !sameHead || prop_('L_' + spec.name) !== sig) {
    rebuild_(sh, cols, rows.length);
    sh.getRange(1, 1, rows.length + 1, w).setValues([headers].concat(rows));
    setProp_('L_' + spec.name, sig);
    return rows.length;
  }
  // Bố cục như cũ: chỉ ghi khoảng dòng khác nhau (nhật ký dài không bị ghi lại cả trang).
  const a = cur.rows.map(function (r) {
    return rowKey_(r, w);
  });
  const b = (t.rows || []).map(function (r) {
    return rowKey_(r, w);
  });
  const n = Math.max(a.length, b.length);
  let first = 0;
  while (first < n && a[first] === b[first]) first++;
  if (first === n) return rows.length;
  let last = n - 1;
  while (last > first && a[last] === b[last]) last--;
  const vals = [];
  for (let i = first; i <= last; i++) vals.push(i < rows.length ? rows[i] : padRow_([], w));
  const r0 = grow_(sh, last + 2 + EXTRA_ROWS, w);
  prepRows_(sh, cols, first + 2, vals.length);
  if (sh.getMaxRows() > r0) prepRows_(sh, cols, r0 + 1, sh.getMaxRows() - r0);
  sh.getRange(first + 2, 1, vals.length, w).setValues(vals);
  return rows.length;
}

// ---------- trang xem, hướng dẫn ----------
function writeView_(name, rows) {
  const existed = !!ss_().getSheetByName(name);
  const sh = sheet_(name);
  let w = 0;
  (rows || []).forEach(function (r) {
    if (r && r.length > w) w = r.length;
  });
  const data = (rows || []).map(function (r) {
    return padRow_(r, w).map(safe_);
  });
  const h = hash_(JSON.stringify(data));
  if (existed && prop_('V_' + name) === h) return data.length;
  sh.clear();
  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).clearDataValidations();
  if (data.length && w) {
    grow_(sh, data.length, w);
    const rg = sh.getRange(1, 1, data.length, w);
    rg.setNumberFormats(
      data.map(function (r) {
        return r.map(function (v) {
          return typeof v === 'number' ? 'General' : '@';
        });
      }),
    );
    rg.setValues(data);
  }
  try {
    sh.setTabColor(name === GUIDE_SHEET ? '#9aa5a0' : '#2f6b57');
    if (name === GUIDE_SHEET && data.length)
      sh.getRange(1, 1).setFontWeight('bold').setFontSize(16);
  } catch {
    /* trang trí */
  }
  setProp_('V_' + name, h);
  return data.length;
}

// ---------- bản sao lưu ----------
function backupCount_(sh) {
  if (!sh || sh.getLastRow() < 2) return 0;
  return Number(sh.getRange(2, 3).getValue()) || 0;
}
function hasBackup_() {
  return backupCount_(ss_().getSheetByName(BACKUP_SHEET)) > 0;
}
function writeBackup_(json, at, hash) {
  const sh = sheet_(BACKUP_SHEET);
  const oldN = backupCount_(sh);
  const parts = [];
  for (let i = 0; i < json.length; i += CHUNK) parts.push(json.slice(i, i + CHUNK));
  if (!parts.length) parts.push('');
  const n = Math.max(parts.length, oldN);
  grow_(sh, n + 1, 4);
  const vals = [['Phần', 'Dữ liệu (đừng sửa)', 'Số phần', 'Lúc sao lưu']];
  for (let k = 0; k < n; k++) {
    if (k < parts.length) {
      vals.push([
        String(k + 1),
        CHUNK_MARK + parts[k],
        k === 0 ? String(parts.length) : '',
        k === 0 ? String(at || '') : '',
      ]);
    } else vals.push(['', '', '', '']);
  }
  const rg = sh.getRange(1, 1, n + 1, 4);
  rg.setNumberFormat('@');
  rg.setValues(vals);
  sh.hideSheet();
  setProp_('BK_HASH', hash || hash_(json));
  return parts.length;
}
function readBackup_() {
  const sh = ss_().getSheetByName(BACKUP_SHEET);
  const n = backupCount_(sh);
  if (!n) return null;
  const vals = sh.getRange(2, 2, n, 1).getValues();
  let s = '';
  for (let i = 0; i < vals.length; i++) {
    const part = String(vals[i][0]);
    if (part.charAt(0) !== CHUNK_MARK) return null;
    s += part.slice(1);
  }
  return { backup: s, at: String(sh.getRange(2, 4).getValue() || '') };
}

// ---------- hành động ----------
function pull_(req) {
  const tables = readTables_(names_(req));
  return { ok: true, version: SPEC.version, tables: tables, digest: digest_(tables) };
}
function snapshot_(req) {
  if (!req.tables || typeof req.tables !== 'object')
    return { ok: false, error: 'Thiếu dữ liệu bảng.' };
  const names = names_(req);
  const cur = readTables_(names);
  if (typeof req.digest === 'string' && req.digest !== '' && digest_(cur) !== req.digest) {
    return { ok: false, error: 'conflict' };
  }
  // Gói không kèm bản sao lưu chỉ hợp lệ khi Sheet còn bản sao lưu. Kiểm trước khi ghi gì.
  if (typeof req.backup !== 'string' && !hasBackup_()) return { ok: false, error: 'need_backup' };
  const counts = {};
  SPEC.sheets.forEach(function (spec) {
    const t = req.tables[spec.name];
    if (t && Array.isArray(t.headers) && Array.isArray(t.rows))
      counts[spec.name] = writeEdit_(spec, t, cur[spec.name]);
  });
  const views = [];
  if (req.sheets && typeof req.sheets === 'object') {
    Object.keys(req.sheets).forEach(function (n) {
      if (n === BACKUP_SHEET || n === GUIDE_SHEET || EDIT_NAMES.indexOf(n) >= 0) return;
      if (!Array.isArray(req.sheets[n])) return;
      counts[n] = writeView_(n, req.sheets[n]);
      views.push(n);
    });
  }
  if (Array.isArray(req.guide)) writeView_(GUIDE_SHEET, req.guide);
  const chunks =
    typeof req.backup === 'string'
      ? writeBackup_(req.backup, req.at, typeof req.backupHash === 'string' ? req.backupHash : '')
      : backupCount_(ss_().getSheetByName(BACKUP_SHEET));
  order_([GUIDE_SHEET].concat(views, EDIT_NAMES));
  return {
    ok: true,
    version: SPEC.version,
    counts: counts,
    chunks: chunks,
    digest: digest_(readTables_(names)),
  };
}
function order_(names) {
  try {
    const ss = ss_();
    let pos = 1;
    names.forEach(function (n) {
      const sh = ss.getSheetByName(n);
      if (!sh) return;
      if (sh.getIndex() !== pos) {
        ss.setActiveSheet(sh);
        ss.moveActiveSheet(pos);
      }
      pos++;
    });
  } catch {
    /* thứ tự trang chỉ để dễ nhìn */
  }
}

// ---------- API ----------
function respond_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  );
}
// So sánh thời gian hằng (không lộ độ dài khớp qua thời gian chạy).
function constEq_(a, b) {
  const n = Math.max(a.length, b.length);
  let d = a.length ^ b.length;
  for (let i = 0; i < n; i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}
function doGet() {
  return respond_({ ok: true, service: MODULE.service, version: SPEC.version });
}
function doPost(e) {
  let req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch {
    return respond_({ ok: false, error: 'bad_request' });
  }
  if (!req || typeof req !== 'object') return respond_({ ok: false, error: 'bad_request' });
  const key = getKey_(false);
  if (!key || !constEq_(String(req.key || ''), key)) {
    Utilities.sleep(1000);
    return respond_({ ok: false, error: 'auth' });
  }
  // Gói nén: { key, gz } với gz = base64 của gzip JSON. Khóa đã được kiểm ở trên.
  if (typeof req.gz === 'string') {
    try {
      const blob = Utilities.newBlob(Utilities.base64Decode(req.gz), 'application/x-gzip');
      req = JSON.parse(Utilities.ungzip(blob).getDataAsString('UTF-8'));
    } catch {
      return respond_({ ok: false, error: 'Không đọc được gói nén.' });
    }
    if (!req || typeof req !== 'object') return respond_({ ok: false, error: 'bad_request' });
  }
  if (req.action === 'ping')
    return respond_({ ok: true, service: MODULE.service, version: SPEC.version });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_MS)) return respond_({ ok: false, error: 'busy' });
  try {
    ensureTz_();
    switch (req.action) {
      case 'digest':
        return respond_({
          ok: true,
          version: SPEC.version,
          digest: digest_(readTables_(names_(req))),
        });
      case 'pull':
        return respond_(pull_(req));
      case 'snapshot':
        return respond_(snapshot_(req));
      case 'restore': {
        const b = readBackup_();
        return respond_(
          b
            ? { ok: true, version: SPEC.version, backup: b.backup, at: b.at }
            : { ok: true, version: SPEC.version },
        );
      }
      default:
        return respond_({ ok: false, error: 'Hành động không hợp lệ' });
    }
  } catch (err) {
    return respond_({ ok: false, error: String((err && err.message) || err) });
  } finally {
    lock.releaseLock();
  }
}

// Tự ghi giờ sửa vào cột "Sửa lúc" khi sửa tay ô dữ liệu. App dựa vào đó để biết bên nào sửa sau cùng.
function onEdit(e) {
  try {
    const rg = e && e.range;
    if (!rg) return;
    const sh = rg.getSheet();
    if (EDIT_NAMES.indexOf(sh.getName()) < 0) return;
    const lastCol = sh.getLastColumn();
    if (lastCol < 1) return;
    const hdr = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
    const si = hdr.indexOf(SPEC.tech.stamp);
    if (si < 0) return;
    const ni = hdr.indexOf(SPEC.tech.note);
    const first = Math.max(2, rg.getRow());
    const last = rg.getRow() + rg.getNumRows() - 1;
    if (last < first) return;
    const c0 = rg.getColumn() - 1;
    const c1 = c0 + rg.getNumColumns() - 1;
    let data = false;
    for (let c = c0; c <= c1; c++) if (c !== si && c !== ni) data = true;
    if (!data) return;
    const now = new Date().toISOString();
    const vals = [];
    for (let i = first; i <= last; i++) vals.push([now]);
    sh.getRange(first, si + 1, vals.length, 1)
      .setNumberFormat('@')
      .setValues(vals);
  } catch {
    /* không để lỗi chặn việc sửa tay */
  }
}

// ---------- khóa và menu ----------
function getKey_(create) {
  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty('APP_KEY');
  if (!key && create) {
    const hex = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    key = '';
    for (let i = 0; i < 32; i++)
      key += KEY_ALPHABET.charAt(parseInt(hex.substr(i * 2, 2), 16) & 63);
    props.setProperty('APP_KEY', key);
  }
  return key;
}
function esc_(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function showConnection() {
  const key = getKey_(true);
  const url = String(ScriptApp.getService().getUrl() || '');
  const code = url + '#' + key;
  const js = function (v) {
    return JSON.stringify(v).replace(/</g, '\\u003c');
  };
  const html = HtmlService.createHtmlOutput(
    '<div style="font:14px sans-serif">' +
      '<p>Chép mã kết nối này, dán vào ô "Mã kết nối" trong app Manager. Giữ bí mật mã này.</p>' +
      '<textarea id="c" rows="4" style="width:100%;font:12px monospace;box-sizing:border-box" readonly onfocus="this.select()">' +
      esc_(code) +
      '</textarea>' +
      '<p style="color:#555">Nếu địa chỉ không kết thúc bằng /exec: trong Apps Script bấm Triển khai, Quản lý triển khai, ' +
      'chép URL ứng dụng web rồi dán vào ô dưới.</p>' +
      '<input id="u" style="width:100%;font:12px monospace;padding:6px;box-sizing:border-box" value="' +
      esc_(url) +
      '"></div>' +
      '<script>var K=' +
      js(key) +
      ';document.getElementById("u").addEventListener("input",function(){' +
      'var u=this.value.trim();document.getElementById("c").value=/^https:\\/\\/script\\.google\\.com\\/[^\\s#]+\\/exec$/.test(u)?u+"#"+K:"";});</script>',
  )
    .setWidth(520)
    .setHeight(340);
  SpreadsheetApp.getUi().showModalDialog(html, 'Mã kết nối cho điện thoại');
}
function resetKey() {
  PropertiesService.getScriptProperties().deleteProperty('APP_KEY');
  showConnection();
}
function onOpen() {
  try {
    ensureTz_();
  } catch {
    /* bỏ qua */
  }
  SpreadsheetApp.getUi()
    .createMenu(MODULE.menu)
    .addItem('Mã kết nối cho điện thoại', 'showConnection')
    .addItem('Đổi khóa (thu hồi mã cũ)', 'resetKey')
    .addToUi();
}
