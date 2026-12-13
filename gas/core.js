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
// Chỉ dùng cho ô KHÔNG định dạng '@' (ngày, số): chuỗi bắt đầu bằng = + - @ ở đó bị Sheets hiểu là
// công thức, nên thêm dấu nháy. Ô '@' giữ nguyên chữ, không thêm gì (như bản v1 đang chạy).
// TODO(triển khai): thử thật trên Sheet setValues([["=1+1","'x","-x"]]) vào ô '@' — đang chờ kết quả.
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
function cell_(v, tz) {
  if (isDate_(v)) {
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
  const tz = tz_();
  const conv = function (c) {
    return cell_(c, tz);
  };
  const headers = vals[0].map(function (h) {
    return String(conv(h));
  });
  const rows = [];
  for (let i = 1; i < vals.length; i++) rows.push(vals[i].map(conv));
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
function fmtOf_(c) {
  return FORMATS[c.type] || '@';
}
function nonEmpty_(v) {
  return v !== '' && v != null;
}
function identity_(pos) {
  return pos.every(function (p, j) {
    return p === j;
  });
}
// Định dạng và danh sách chọn cho các dòng [from, from+count) ở các cột `pos` (vị trí 0-based trên trang).
// Đặt lại mỗi lần ghi, TRƯỚC khi ghi giá trị, để ô không bị Sheets tự đổi kiểu.
// `fresh` (bố cục vừa đổi): cột không có danh sách chọn thì xóa danh sách cũ.
function prepRows_(sh, cols, pos, from, count, fresh) {
  if (count <= 0) return;
  if (identity_(pos)) {
    const one = cols.map(fmtOf_);
    const fmts = [];
    for (let i = 0; i < count; i++) fmts.push(one);
    sh.getRange(from, 1, count, cols.length).setNumberFormats(fmts);
  } else {
    cols.forEach(function (c, j) {
      sh.getRange(from, pos[j] + 1, count, 1).setNumberFormat(fmtOf_(c));
    });
  }
  cols.forEach(function (c, j) {
    const rg = sh.getRange(from, pos[j] + 1, count, 1);
    if (c.list && c.list.length) {
      rg.setDataValidation(
        SpreadsheetApp.newDataValidation()
          .requireValueInList(c.list, true)
          .setAllowInvalid(true)
          .build(),
      );
    } else if (fresh) rg.clearDataValidations();
  });
}
// Ô gửi lên: ngày "YYYY-MM-DD" ở cột ngày thành ngày thật; ô '@' giữ nguyên chữ; ô khác chống công thức.
function outRow_(cols, r, tz) {
  return cols.map(function (c, j) {
    const v = r && r[j] != null ? r[j] : '';
    if (c.type === 'date' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
      return Utilities.parseDate(v, tz, 'yyyy-MM-dd');
    }
    return fmtOf_(c) === '@' ? v : safe_(v);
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
// Cột người dùng tự thêm được mang theo (xem `carry_`), không bị mất.
function rebuild_(sh, cols, nRows, width) {
  sh.clear();
  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).clearDataValidations();
  try {
    sh.setConditionalFormatRules([]);
  } catch {
    /* bỏ qua */
  }
  grow_(sh, nRows + 1 + EXTRA_ROWS, width);
  sh.getRange(1, 1, 1, width).setNumberFormat('@');
  prepRows_(
    sh,
    cols,
    cols.map(function (_c, j) {
      return j;
    }),
    2,
    sh.getMaxRows() - 1,
    true,
  );
  styleEdit_(sh, cols);
}
// Ghép dữ liệu cột người dùng tự thêm (`extras`, vị trí cũ) vào dòng mới: theo Mã, dòng chưa có Mã thì theo
// nội dung các cột dữ liệu. Dòng cũ không ghép được mà có dữ liệu ở cột thêm → giữ lại ở cuối ("mồ côi":
// các cột dữ liệu trống nên app bỏ qua khi đọc). Bất biến: script không bao giờ xóa chữ người dùng gõ ở cột thêm.
function carry_(body, curHead, pos, headers, extras, outRows, tz) {
  const out = { vals: [], orphans: [] };
  if (!extras.length) {
    out.vals = outRows.map(function () {
      return [];
    });
    return out;
  }
  const tech = [SPEC.tech.id, SPEC.tech.del, SPEC.tech.stamp, SPEC.tech.note];
  const dataIdx = [];
  headers.forEach(function (h, k) {
    if (pos[k] >= 0 && tech.indexOf(h) < 0) dataIdx.push(k);
  });
  const idCol = curHead.indexOf(SPEC.tech.id);
  const byId = {};
  const byKey = {};
  const used = [];
  body.forEach(function (r, i) {
    if (
      !extras.some(function (j) {
        return nonEmpty_(r[j]);
      })
    )
      return;
    const id = idCol >= 0 ? String(cell_(r[idCol], tz)).trim() : '';
    if (id) {
      if (!(id in byId)) byId[id] = i;
      return;
    }
    const key = dataIdx
      .map(function (k) {
        return String(cell_(r[pos[k]], tz)).trim();
      })
      .join('\u0001');
    (byKey[key] = byKey[key] || []).push(i);
  });
  outRows.forEach(function (r) {
    const id = String(r[0] == null ? '' : r[0]).trim();
    let old = id in byId && !used[byId[id]] ? byId[id] : -1;
    if (old < 0) {
      const key = dataIdx
        .map(function (k) {
          return String(r[k] == null ? '' : r[k]).trim();
        })
        .join('\u0001');
      const list = byKey[key] || [];
      while (list.length && used[list[0]]) list.shift();
      if (list.length) old = list.shift();
    }
    if (old >= 0) used[old] = true;
    out.vals.push(
      extras.map(function (j) {
        return old >= 0 && body[old][j] != null ? body[old][j] : '';
      }),
    );
  });
  body.forEach(function (r, i) {
    if (used[i]) return;
    const ex = extras.map(function (j) {
      return r[j] != null ? r[j] : '';
    });
    if (ex.some(nonEmpty_)) out.orphans.push(ex);
  });
  return out;
}
function extraFmt_(v) {
  if (isDate_(v)) return 'yyyy-mm-dd';
  return typeof v === 'number' ? 'General' : '@';
}
function writeEdit_(spec, t) {
  const existed = !!ss_().getSheetByName(spec.name);
  const sh = sheet_(spec.name);
  const tz = tz_();
  const headers = (t.headers || []).map(String);
  const w = headers.length;
  const cols = colTypes_(spec, headers);
  const rows = (t.rows || []).map(function (r) {
    return outRow_(cols, r, tz);
  });
  const grid =
    existed && sh.getLastRow() > 0 && sh.getLastColumn() > 0 ? sh.getDataRange().getValues() : [];
  const curHead = grid.length
    ? grid[0].map(function (h) {
        return String(cell_(h, tz)).trim();
      })
    : [];
  const body = grid.slice(1);
  // Trang thiếu cột bắt buộc mà có dữ liệu: app bỏ qua khi đọc, script cũng không ghi đè.
  const hasData = body.some(function (r) {
    return r.some(nonEmpty_);
  });
  const missingNeed = spec.cols.some(function (c) {
    return !c.optional && curHead.indexOf(c.header) < 0;
  });
  if (hasData && missingNeed) return -1;

  const pos = headers.map(function (h) {
    return curHead.indexOf(h);
  });
  const found =
    grid.length > 0 &&
    pos.every(function (p) {
      return p >= 0;
    });
  const known = {};
  pos.forEach(function (p) {
    if (p >= 0) known[p] = true;
  });
  // Cột người dùng tự thêm: tiêu đề lạ, hoặc tiêu đề trống mà có dữ liệu.
  const extras = [];
  for (let j = 0; j < curHead.length; j++) {
    if (known[j]) continue;
    if (
      nonEmpty_(grid[0][j]) ||
      body.some(function (r) {
        return nonEmpty_(r[j]);
      })
    )
      extras.push(j);
  }
  const sig = layoutSig_(cols) + '@' + (found ? pos.join(',') : '');
  const sameLayout = found && prop_('L_' + spec.name) === sig;

  if (!found) {
    // Bố cục đổi (app nâng cấp thêm/đổi cột) hoặc trang mới: dựng lại, cột dữ liệu đứng đầu, cột thêm theo sau.
    const c = carry_(body, curHead, pos, headers, extras, t.rows || [], tz);
    const width = w + extras.length;
    const all = rows
      .map(function (r, i) {
        return r.concat(c.vals[i].length ? c.vals[i] : padRow_([], extras.length));
      })
      .concat(
        c.orphans.map(function (ex) {
          return padRow_([], w).concat(ex);
        }),
      );
    rebuild_(sh, cols, all.length, width);
    const head = headers.concat(
      extras.map(function (j) {
        return grid[0][j];
      }),
    );
    if (extras.length && all.length) {
      sh.getRange(2, w + 1, all.length, extras.length).setNumberFormats(
        all.map(function (r) {
          return r.slice(w).map(extraFmt_);
        }),
      );
    }
    sh.getRange(1, 1, all.length + 1, width).setValues([head].concat(all));
    setProp_('L_' + spec.name, layoutSig_(cols) + '@' + headers.map((_h, j) => j).join(','));
    return rows.length;
  }

  if (!extras.length && identity_(pos) && sameLayout) {
    // Bố cục như cũ: chỉ ghi khoảng dòng khác nhau (nhật ký dài không bị ghi lại cả trang).
    const a = body.map(function (r) {
      return rowKey_(
        r.map(function (x) {
          return cell_(x, tz);
        }),
        w,
      );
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
    prepRows_(sh, cols, pos, first + 2, vals.length, false);
    if (sh.getMaxRows() > r0) prepRows_(sh, cols, pos, r0 + 1, sh.getMaxRows() - r0, false);
    sh.getRange(first + 2, 1, vals.length, w).setValues(vals);
    return rows.length;
  }

  // Mọi cột dữ liệu có mặt nhưng có cột thêm / cột bị dời chỗ: ghi tại chỗ theo vị trí tiêu đề,
  // cột thêm được sắp lại theo dòng (theo Mã), không cột nào bị xóa.
  const c = carry_(body, curHead, pos, headers, extras, t.rows || [], tz);
  let width = curHead.length;
  pos.forEach(function (p) {
    if (p + 1 > width) width = p + 1;
  });
  const place = function (known0, ex) {
    const o = padRow_([], width);
    if (known0) {
      known0.forEach(function (v, k) {
        o[pos[k]] = v;
      });
    }
    extras.forEach(function (j, x) {
      o[j] = ex[x];
    });
    return o;
  };
  const all = rows
    .map(function (r, i) {
      return place(r, c.vals[i].length ? c.vals[i] : padRow_([], extras.length));
    })
    .concat(
      c.orphans.map(function (ex) {
        return place(null, ex);
      }),
    );
  const n = Math.max(all.length, body.length);
  while (all.length < n) all.push(padRow_([], width));
  const r0 = grow_(sh, n + 1 + EXTRA_ROWS, width);
  if (!sameLayout) prepRows_(sh, cols, pos, 2, sh.getMaxRows() - 1, true);
  else {
    if (n) prepRows_(sh, cols, pos, 2, n, false);
    if (sh.getMaxRows() > r0) prepRows_(sh, cols, pos, r0 + 1, sh.getMaxRows() - r0, false);
  }
  if (n) sh.getRange(2, 1, n, width).setValues(all);
  setProp_('L_' + spec.name, sig);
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
    return padRow_(r, w);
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
          return typeof v === 'string' ? '@' : 'General';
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
function writeBackup_(json, at) {
  const sh = sheet_(BACKUP_SHEET);
  const oldN = backupCount_(sh);
  const parts = [];
  // Cắt theo ranh giới ký tự: không để phần kết thúc ở nửa đầu một cặp thay thế (emoji…).
  for (let i = 0; i < json.length;) {
    let end = Math.min(i + CHUNK, json.length);
    const c = json.charCodeAt(end - 1);
    if (end < json.length && c >= 0xd800 && c <= 0xdbff) end--;
    parts.push(json.slice(i, end));
    i = end;
  }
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
      counts[spec.name] = writeEdit_(spec, t);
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
      ? writeBackup_(req.backup, req.at)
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
