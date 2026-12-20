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
  int: 'General',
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
// Trang còn mang tên cũ (`aka`): đổi tên tại chỗ. Đã có trang tên mới thì trang cũ là của người dùng, không đụng tới.
function renameSheets_() {
  const ss = ss_();
  SPEC.sheets.forEach(function (s) {
    if (!s.aka || ss.getSheetByName(s.name)) return;
    for (let i = 0; i < s.aka.length; i++) {
      const old = ss.getSheetByName(s.aka[i]);
      if (old) {
        old.setName(s.name);
        return;
      }
    }
  });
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
// Mọi chuỗi người dùng ghi lên Sheet qua setValues: bắt đầu bằng = + - @ hoặc ' thì thêm một dấu ' đứng đầu.
// Đã thử trên Sheet thật: định dạng '@' KHÔNG chặn công thức khi setValues ("=1+1" thành công thức, "'x" bị
// bỏ dấu '), nên áp dụng cho mọi ô. Sheets coi dấu ' đầu là tiền tố nháy, getValues trả lại chuỗi gốc.
function safe_(v) {
  if (v == null) return '';
  return typeof v === 'string' && /^[=+\-@']/.test(v) ? "'" + v : v;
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
// Cột spec còn mang tiêu đề cũ (`aka`) trên trang: [{ at: vị trí 0-based, header: tên mới }]. Chỉ đổi khi tiêu đề mới
// chưa có trên trang: có cả hai thì cột cũ là cột người dùng, không đụng tới.
function renames_(spec, head) {
  const out = [];
  if (!spec) return out;
  const trimmed = head.map(function (h) {
    return String(h).trim();
  });
  spec.cols.forEach(function (c) {
    if (!c.aka || trimmed.indexOf(c.header) >= 0) return;
    for (let j = 0; j < trimmed.length; j++) {
      if (c.aka.indexOf(trimmed[j]) >= 0) {
        out.push({ at: j, header: c.header });
        return;
      }
    }
  });
  return out;
}
function specOf_(name) {
  return SPEC.sheets.filter(function (s) {
    return s.name === name;
  })[0];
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
  // Tiêu đề cũ trả về bằng tên mới để app và digest_ thấy đúng cột; ô trên Sheet chỉ đổi khi snapshot ghi trang.
  renames_(specOf_(name), headers).forEach(function (r) {
    headers[r.at] = r.header;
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
// Dấu vân tay chỉ phủ những gì app đọc: cột Mã, cột spec và cột kỹ thuật (tìm theo tiêu đề) của các trang
// sửa được. Cột người dùng tự thêm không tính: công thức như NOW()/RAND() ở đó không gây xung đột mãi mãi.
// Dòng trống ở cuối (sau khi bỏ cột người dùng) không tính, để công thức mảng tràn xuống không đổi dấu.
function digest_(tables) {
  const out = {};
  SPEC.sheets.forEach(function (spec) {
    const t = tables[spec.name];
    if (!t) return;
    const idx = [];
    t.headers.forEach(function (h, j) {
      if (spec.headers.indexOf(String(h).trim()) >= 0) idx.push(j);
    });
    const rows = t.rows.map(function (r) {
      return idx.map(function (j) {
        return r[j] == null ? '' : r[j];
      });
    });
    while (rows.length && !rows[rows.length - 1].some(nonEmpty_)) rows.pop();
    out[spec.name] = [
      idx.map(function (j) {
        return t.headers[j];
      }),
      rows,
    ];
  });
  return hash_(JSON.stringify(out));
}

// Có ô "Sửa lúc" nào từ `t0` (chuỗi ISO) trở đi không: có sửa tay trong lúc script đang ghi.
function editedSince_(tables, t0) {
  return Object.keys(tables).some(function (n) {
    const t = tables[n];
    const si = t.headers
      .map(function (h) {
        return String(h).trim();
      })
      .indexOf(SPEC.tech.stamp);
    return (
      si >= 0 &&
      t.rows.some(function (r) {
        const v = String(r[si] == null ? '' : r[si]);
        return v !== '' && v >= t0;
      })
    );
  });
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
      return (
        c.header +
        ':' +
        c.type +
        ':' +
        (c.list || []).join(',') +
        (c.source ? ':' + c.source.sheet + '!' + c.source.header : '')
      );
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
function colLetter_(n) {
  let s = '';
  for (let k = n; k > 0; k = Math.floor((k - 1) / 26))
    s = String.fromCharCode(65 + ((k - 1) % 26)) + s;
  return s;
}
// Cột tên của trang cha (tìm theo tiêu đề), từ dòng 2 trở xuống: nguồn danh sách thả xuống của cột chọn cha.
function sourceRange_(src) {
  try {
    const psh = ss_().getSheetByName(src.sheet);
    if (!psh || psh.getLastColumn() < 1) return null;
    const hdr = psh.getRange(1, 1, 1, psh.getLastColumn()).getValues()[0];
    const j = hdr
      .map(function (h) {
        return String(h).trim();
      })
      .indexOf(src.header);
    if (j < 0) return null;
    const L = colLetter_(j + 1);
    return psh.getRange(L + '2:' + L);
  } catch {
    return null;
  }
}
// Cột Mã người dùng không cần thấy: luôn ẩn (ẩn rồi thì không gọi lại).
function hideId_(sh, pos) {
  try {
    if (pos >= 0 && !sh.isColumnHiddenByUser(pos + 1)) sh.hideColumns(pos + 1);
  } catch {
    /* trang trí */
  }
}
// Định dạng và danh sách chọn cho các dòng [from, from+count) ở các cột `pos` (vị trí 0-based trên trang).
// Đặt lại mỗi lần ghi, TRƯỚC khi ghi giá trị, để ô không bị Sheets tự đổi kiểu. Chỉ đụng cột của spec.
// `fresh` (bố cục vừa đổi): xóa danh sách chọn cũ trên đúng các cột này rồi mới đặt lại.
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
    if (fresh) rg.clearDataValidations();
    const src = c.source ? sourceRange_(c.source) : null;
    if (src) {
      rg.setDataValidation(
        SpreadsheetApp.newDataValidation()
          .requireValueInRange(src, true)
          .setAllowInvalid(true)
          .build(),
      );
    } else if (c.list && c.list.length) {
      rg.setDataValidation(
        SpreadsheetApp.newDataValidation()
          .requireValueInList(c.list, true)
          .setAllowInvalid(true)
          .build(),
      );
    }
  });
}
// Ô gửi lên: ngày "YYYY-MM-DD" ở cột ngày thành ngày thật; mọi chuỗi khác qua safe_.
function outRow_(cols, r, tz) {
  return cols.map(function (c, j) {
    const v = r && r[j] != null ? r[j] : '';
    if (c.type === 'date' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
      return Utilities.parseDate(v, tz, 'yyyy-MM-dd');
    }
    return safe_(v);
  });
}
function styleEdit_(sh, cols, pos) {
  try {
    sh.setFrozenRows(1);
    sh.setTabColor('#e0933a');
    cols.forEach(function (c, j) {
      const h = sh.getRange(1, pos[j] + 1);
      h.setFontWeight('bold').setFontColor('#ffffff').setBackground('#2f6b57');
      const tech =
        c.header === SPEC.tech.id || c.header === SPEC.tech.stamp || c.header === SPEC.tech.note;
      if (tech) h.setBackground('#7f938b');
      if (c.header === SPEC.tech.del) h.setBackground('#b4562e');
    });
  } catch {
    /* trang trí: lỗi ở đây không được làm hỏng việc đồng bộ */
  }
}
// Trang mới (hoặc chưa có cột Mã và chưa có dữ liệu): dựng từ đầu. Trang đã có dữ liệu không bao giờ bị xóa trắng.
function buildFresh_(sh, cols, headers, rows) {
  const w = headers.length;
  sh.clear();
  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).clearDataValidations();
  try {
    sh.setConditionalFormatRules([]);
  } catch {
    /* bỏ qua */
  }
  grow_(sh, rows.length + 1 + EXTRA_ROWS, w);
  const pos = headers.map(function (_h, j) {
    return j;
  });
  // Tiêu đề trước: danh sách thả xuống tìm cột nguồn theo tiêu đề (kể cả cột cha cùng trang).
  sh.getRange(1, 1, 1, w)
    .setNumberFormat('@')
    .setValues([headers.map(safe_)]);
  prepRows_(sh, cols, pos, 2, sh.getMaxRows() - 1, true);
  if (rows.length) sh.getRange(2, 1, rows.length, w).setValues(rows);
  styleEdit_(sh, cols, pos);
  hideId_(sh, headers.indexOf(SPEC.tech.id));
}
// Ghi các cột của spec tại vị trí của chúng (từng đoạn cột liền nhau), không đụng cột khác.
// `rows[i]` theo thứ tự cột của spec, ghi vào dòng `from + i`.
function writeKnown_(sh, pos, rows, from) {
  if (!rows.length) return;
  const order = pos
    .map(function (p, k) {
      return [p, k];
    })
    .sort(function (x, y) {
      return x[0] - y[0];
    });
  let a = 0;
  while (a < order.length) {
    let b = a;
    while (b + 1 < order.length && order[b + 1][0] === order[b][0] + 1) b++;
    const ks = order.slice(a, b + 1).map(function (x) {
      return x[1];
    });
    sh.getRange(from, order[a][0] + 1, rows.length, ks.length).setValues(
      rows.map(function (r) {
        return ks.map(function (k) {
          return r[k];
        });
      }),
    );
    a = b + 1;
  }
}
// Ghi một trang sửa được TẠI CHỖ, giữ thứ tự dòng hiện có trên Sheet (app gộp theo Mã nên thứ tự không quan trọng):
// - bản ghi đã có: sửa ngay trên dòng của nó, chỉ các ô cột spec (tìm theo tiêu đề);
// - dòng gõ tay app đã nhận (chưa có Mã) / dòng bị từ chối: giữ dòng, ghi Mã và ô đã chuẩn hóa / lý do;
// - bản ghi mới: thêm ở cuối;
// - bản ghi rời khỏi Sheet (thùng rác, dấu Xóa): xóa cả dòng bằng thao tác của Sheets, từ dưới lên.
// Script không bao giờ đọc hay ghi ô ở cột người dùng tự thêm: Sheets tự dời công thức, định dạng, ghi chú…
// theo dòng khi xóa dòng / chèn cột.
function writeEdit_(spec, t) {
  const existed = !!ss_().getSheetByName(spec.name);
  const sh = sheet_(spec.name);
  const tz = tz_();
  const headers = (t.headers || []).map(String);
  const w = headers.length;
  const cols = colTypes_(spec, headers);
  const out = (t.rows || []).map(function (r) {
    return padRow_(r, w);
  });
  const grid =
    existed && sh.getLastRow() > 0 && sh.getLastColumn() > 0 ? sh.getDataRange().getValues() : [];
  const curHead = grid.length
    ? grid[0].map(function (h) {
        return String(cell_(h, tz)).trim();
      })
    : [];
  const body = grid.slice(1);
  // Tiêu đề cũ đổi tại chỗ (chỉ trong bộ nhớ ở đây; ghi ô sau khi chắc chắn được ghi trang).
  const renames = renames_(spec, curHead);
  renames.forEach(function (r) {
    curHead[r.at] = r.header;
  });
  const hasData = body.some(function (r) {
    return r.some(nonEmpty_);
  });
  // Trang thiếu cột bắt buộc mà có dữ liệu: app bỏ qua khi đọc, script cũng không ghi đè.
  const missingNeed = spec.cols.some(function (c) {
    return !c.optional && curHead.indexOf(c.header) < 0;
  });
  if (hasData && missingNeed) return -1;
  if (!grid.length || (curHead.indexOf(SPEC.tech.id) < 0 && !hasData)) {
    const rows0 = out.map(function (r) {
      return outRow_(cols, r, tz);
    });
    buildFresh_(sh, cols, headers, rows0);
    setProp_('L_' + spec.name, layoutSig_(cols) + '@' + headers.map((_h, j) => j).join(','));
    return out.length;
  }

  // 0) Đổi chữ ô tiêu đề cũ sang tên mới, tại chỗ: không chèn cột, dữ liệu dưới cột không bị động tới.
  renames.forEach(function (r) {
    sh.getRange(1, r.at + 1)
      .setNumberFormat('@')
      .setValue(safe_(r.header));
  });

  // 1) Bố cục: cột spec còn thiếu được chèn bằng thao tác của Sheets, ngay sau cột spec đứng trước nó
  //    (cột dữ liệu mới vì vậy nằm trước các cột kỹ thuật). Cột spec không còn dùng: để nguyên, thành cột người dùng.
  let inserted = false;
  headers.forEach(function (h, k) {
    if (curHead.indexOf(h) >= 0) return;
    const prev = k === 0 ? -1 : curHead.indexOf(headers[k - 1]);
    if (prev < 0) sh.insertColumnBefore(1);
    else sh.insertColumnAfter(prev + 1);
    const at = prev + 1; // vị trí 0-based của cột mới
    curHead.splice(at, 0, h);
    body.forEach(function (r) {
      r.splice(at, 0, '');
    });
    sh.getRange(1, at + 1)
      .setNumberFormat('@')
      .setValue(safe_(h));
    inserted = true;
  });
  const pos = headers.map(function (h) {
    return curHead.indexOf(h);
  });
  const sig = layoutSig_(cols) + '@' + pos.join(',');
  const fresh = inserted || prop_('L_' + spec.name) !== sig;

  // 2) Ghép dòng gửi lên với dòng trên trang. Dòng Sheet chưa có Mã: theo số dòng app gửi kèm (`t.lines`,
  //    chính xác vì digest bảo đảm Sheet chưa đổi kể từ lúc pull). Còn lại: theo Mã.
  const cur = body.map(function (r) {
    return pos.map(function (p) {
      return cell_(r[p], tz);
    });
  });
  const lines = t.lines || [];
  const drop = {};
  (t.drop || []).forEach(function (l) {
    drop[l] = true;
  });
  const byId = {};
  cur.forEach(function (r, i) {
    const id = String(r[0]).trim();
    if (id) (byId[id] = byId[id] || []).push(i);
  });
  // Dòng theo số dòng app gửi: dòng chưa có Mã, hoặc dòng chép trùng Mã (app cấp Mã mới cho dòng đó).
  // Làm trước hết để dòng giữ Mã không chiếm nhầm dòng của bản chép.
  const used = [];
  const target = out.map(function (_r, n) {
    const l = Number(lines[n]) || 0;
    if (l < 2 || l - 2 >= cur.length || used[l - 2]) return -1;
    if (!cur[l - 2].some(nonEmpty_)) return -1; // dòng trống: gợi ý đã cũ
    const m = String(cur[l - 2][0]).trim();
    if (m && (byId[m] || []).length < 2) return -1;
    used[l - 2] = true;
    return l - 2;
  });
  out.forEach(function (r, n) {
    if (target[n] >= 0) return;
    const list = byId[String(r[0]).trim()];
    while (target[n] < 0 && list && list.length) {
      const k = list.shift();
      if (!used[k]) {
        used[k] = true;
        target[n] = k;
      }
    }
  });

  // 3) Sửa tại chỗ: chỉ những dòng có thay đổi, từng đoạn dòng liền nhau; dòng khác không bị ghi lại.
  const rowsOut = out.map(function (r) {
    return outRow_(cols, r, tz);
  });
  const changed = [];
  target.forEach(function (i, n) {
    if (i < 0) return;
    const same = out[n].every(function (v, k) {
      return String(v == null ? '' : v) === String(cur[i][k] == null ? '' : cur[i][k]);
    });
    if (!same) changed.push([i, rowsOut[n]]);
  });
  changed.sort(function (a, b) {
    return a[0] - b[0];
  });
  if (fresh) prepRows_(sh, cols, pos, 2, sh.getMaxRows() - 1, true);
  for (let a = 0; a < changed.length;) {
    let b = a;
    while (b + 1 < changed.length && changed[b + 1][0] === changed[b][0] + 1) b++;
    const from = changed[a][0] + 2;
    const run = changed.slice(a, b + 1).map(function (x) {
      return x[1];
    });
    if (!fresh) prepRows_(sh, cols, pos, from, run.length, false);
    writeKnown_(sh, pos, run, from);
    a = b + 1;
  }

  // 4) Bản ghi mới: thêm ngay dưới dòng cuối có dữ liệu ở cột spec (cột người dùng không tính: một công thức
  //    mảng tràn tới cuối trang không đẩy bản ghi xuống đáy). Hết dòng thì chèn thêm đúng số dòng cần.
  const add = [];
  target.forEach(function (i, n) {
    if (i < 0) add.push(rowsOut[n]);
  });
  if (add.length) {
    let lastSpec = -1;
    cur.forEach(function (r, i) {
      if (r.some(nonEmpty_)) lastSpec = i;
    });
    const from = lastSpec + 3;
    grow_(sh, from + add.length - 1, curHead.length);
    prepRows_(sh, cols, pos, from, add.length, false);
    writeKnown_(sh, pos, add, from);
  }

  // 5) Dòng rời khỏi Sheet, xóa cả dòng từ dưới lên: dòng có Mã không còn trong dòng gửi lên, hoặc dòng
  //    chưa có Mã mà app nêu tên trong `t.drop`. Dòng chưa có Mã khác không bao giờ bị xóa.
  const gone = [];
  cur.forEach(function (r, i) {
    if (used[i] || !r.some(nonEmpty_)) return;
    if (String(r[0]).trim() || drop[i + 2]) gone.push(i + 2);
  });
  // Sheets không cho xóa hết mọi dòng không cố định: chừa lại một dòng trống.
  if (gone.length && sh.getMaxRows() - 1 <= gone.length) sh.insertRowsAfter(sh.getMaxRows(), 1);
  for (let k = gone.length - 1; k >= 0;) {
    let j = k;
    while (j > 0 && gone[j - 1] === gone[j] - 1) j--;
    sh.deleteRows(gone[j], gone[k] - gone[j] + 1);
    k = j - 1;
  }
  if (fresh) styleEdit_(sh, cols, pos);
  hideId_(sh, pos[headers.indexOf(SPEC.tech.id)]);
  setProp_('L_' + spec.name, sig);
  return out.length;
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
  return {
    ok: true,
    version: SPEC.version,
    names: EDIT_NAMES,
    tables: tables,
    digest: digest_(tables),
  };
}
function snapshot_(req) {
  if (!req.tables || typeof req.tables !== 'object')
    return { ok: false, error: 'Thiếu dữ liệu bảng.' };
  const t0 = new Date().toISOString();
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
  // Dấu vân tay sau khi ghi chỉ đáng tin khi không ai sửa tay trong lúc script chạy: một ô Sửa lúc mới hơn
  // lúc bắt đầu nghĩa là bản app vừa gửi đã thiếu sửa đó, nên trả rỗng để app không giữ bản đã lưu.
  const after = readTables_(names);
  return {
    ok: true,
    version: SPEC.version,
    counts: counts,
    chunks: chunks,
    digest: editedSince_(after, t0) ? '' : digest_(after),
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
        renameSheets_();
        return respond_({
          ok: true,
          version: SPEC.version,
          names: EDIT_NAMES,
          digest: digest_(readTables_(names_(req))),
        });
      case 'pull':
        renameSheets_();
        return respond_(pull_(req));
      case 'snapshot':
        renameSheets_();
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
    // Chỉ ô app đọc mới đóng dấu: sửa ở cột người dùng tự thêm không đổi gì của app (và không đổi digest).
    const spec = SPEC.sheets[EDIT_NAMES.indexOf(sh.getName())];
    for (let c = c0; c <= c1; c++) {
      if (c !== si && c !== ni && spec.headers.indexOf(String(hdr[c] || '').trim()) >= 0)
        data = true;
    }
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
const URL_RE = /^https:\/\/script\.google\.com\/[^\s#]+\/exec$/;
// Hỏi URL ứng dụng web (URL do script tự suy ra có thể thuộc bản triển khai khác nên không dùng).
function askUrl_() {
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt(
    'URL ứng dụng web',
    'Dán URL ứng dụng web: trong Apps Script chọn Triển khai → Quản lý các bản triển khai → URL ứng dụng web, rồi chép.',
    ui.ButtonSet.OK_CANCEL,
  );
  if (res.getSelectedButton() !== ui.Button.OK) return '';
  const u = String(res.getResponseText() || '').trim();
  if (!URL_RE.test(u)) {
    ui.alert('URL không hợp lệ: phải dạng https://script.google.com/.../exec');
    return '';
  }
  setProp_('WEBAPP_URL', u);
  return u;
}
function showConnection() {
  let url = String(prop_('WEBAPP_URL') || '');
  if (!URL_RE.test(url)) url = askUrl_();
  if (!url) return;
  const key = getKey_(true);
  const code = url + '#' + key;
  const html = HtmlService.createHtmlOutput(
    '<div style="font:14px sans-serif">' +
      '<p>Chép mã kết nối này, dán vào ô "Mã kết nối" trong app Manager. Giữ bí mật mã này.</p>' +
      '<textarea rows="4" style="width:100%;font:12px monospace;box-sizing:border-box" readonly onfocus="this.select()">' +
      esc_(code) +
      '</textarea></div>',
  )
    .setWidth(520)
    .setHeight(260);
  SpreadsheetApp.getUi().showModalDialog(html, 'Mã kết nối cho điện thoại');
}
function changeWebAppUrl() {
  if (askUrl_()) showConnection();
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
    .addItem('Đổi URL ứng dụng web', 'changeWebAppUrl')
    .addItem('Đổi khóa (thu hồi mã cũ)', 'resetKey')
    .addToUi();
}
