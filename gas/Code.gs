// Kin & Krust App — Google Apps Script Backend
function getOrCreateSheet(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
  }
  return sheet;
}

function initSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  getOrCreateSheet(ss, "Profil", ["Nama", "Subtitle", "Alamat", "Logo"]);
  getOrCreateSheet(ss, "Produk", ["ID", "FotoURL", "Nama", "Kategori", "HPP", "HargaJual", "Stok", "BOM"]);
  getOrCreateSheet(ss, "BahanBaku", ["ID", "Nama", "Satuan", "Stok", "StokMin", "HargaSatuan", "FotoURL"]);
  getOrCreateSheet(ss, "MutasiBahan", ["ID", "Tanggal", "IDBahan", "NamaBahan", "Satuan", "Tipe", "Sumber", "Jumlah", "StokAkhir", "RefID", "Catatan"]);
  getOrCreateSheet(ss, "NotaPembelian", ["NoNota", "Tanggal", "Supplier", "Ongkir", "TotalNota", "DetailItem"]);
  getOrCreateSheet(ss, "Produksi", ["IDBatch", "Tanggal", "IDProduk", "NamaProduk", "Qty", "TotalHPP", "IDPO", "Catatan", "BahanTerpakai"]);
  getOrCreateSheet(ss, "PreOrder", ["IDPO", "TanggalOrder", "TanggalAmbil", "Pelanggan", "NoHP", "Status", "Subtotal", "Diskon", "Total", "Terbayar", "Catatan", "DetailItem", "RiwayatBayar", "Ongkir", "StokTerpotong", "KloterProduksi"]);
  getOrCreateSheet(ss, "TransaksiPOS", ["NoStruk", "Tanggal", "Pelanggan", "Metode", "Subtotal", "Diskon", "Total", "DetailItem", "Ongkir", "NoHP"]);
  getOrCreateSheet(ss, "Pelanggan", ["ID", "Nama", "NoWA", "Catatan", "DibuatPada", "DiperbaruiPada"]);
  getOrCreateSheet(ss, "ArusKas", ["ID", "Tanggal", "Jenis", "Kategori", "Keterangan", "Nominal"]);
  getOrCreateSheet(ss, "Aset", ["ID", "Nama", "Kategori", "Qty", "HargaSatuan", "TanggalBeli", "Kondisi", "Lokasi"]);
  getOrCreateSheet(ss, "AkunPengguna", ["ID", "Username", "NamaLengkap", "Peran", "Salt", "PasswordHash", "Aktif", "DibuatPada"]);
  return ss;
}

function safeCell(val) {
  var s = val == null ? "" : String(val);
  return s.length > 49000 ? "" : s;
}

function asText(val, fallback) {
  if (val === null || val === undefined) return fallback || "";
  if (val instanceof Date && !isNaN(val.getTime())) {
    return val.toISOString();
  }
  return String(val);
}

function asDateOnly(val, fallback) {
  if (val === null || val === undefined || val === "") return fallback || "";
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, Session.getScriptTimeZone() || "Asia/Jakarta", "yyyy-MM-dd");
  }
  return String(val);
}

function parseJsonArray(raw) {
  try {
    if (!raw) return [];
    var v = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (typeof v === "string") v = JSON.parse(v);
    return Array.isArray(v) ? v : [];
  } catch (e) {
    return [];
  }
}

function parseStockState(raw, status) {
  try {
    if (raw !== undefined && raw !== null && raw !== "") {
      var parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (parsed && typeof parsed === "object") {
        return {
          stockDeducted: Boolean(parsed.deducted),
          stockDeductedItems:
            parsed.items && typeof parsed.items === "object" && !Array.isArray(parsed.items)
              ? parsed.items
              : undefined,
        };
      }
    }
  } catch (e) {}
  return {
    stockDeducted: status === "Selesai",
    stockDeductedItems: undefined,
  };
}

function readTable(sheet, mapper) {
  var rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return [];
  return rows.slice(1).filter(function(r) { return r[0] !== ""; }).map(mapper);
}

function overwriteSheet(sheet, headers, rows) {
  sheet.clearContents();
  sheet.appendRow(headers);
  sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
  }
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function sha256Hex(str) {
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, str, Utilities.Charset.UTF_8);
  var hex = "";
  for (var i = 0; i < digest.length; i++) {
    var v = (digest[i] < 0 ? digest[i] + 256 : digest[i]).toString(16);
    hex += v.length === 1 ? "0" + v : v;
  }
  return hex;
}

function hashUserPassword(password, salt) {
  var acc = salt + ":" + password;
  for (var i = 0; i < 1000; i++) {
    acc = sha256Hex(acc + ":" + salt);
  }
  return acc;
}

function constantTimeEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function normalizeUserRole(role) {
  if (role === "admin" || role === "kasir" || role === "produksi") return role;
  return "kasir";
}

function toPublicUserRow(r) {
  return {
    id: asText(r[0], ""),
    username: asText(r[1], "").trim().toLowerCase(),
    fullName: asText(r[2], ""),
    role: normalizeUserRole(asText(r[3], "kasir")),
    active: String(r[6]).toLowerCase() !== "false",
    createdAt: asText(r[7], "")
  };
}

function listPublicUsers(ss) {
  var sheet = ss.getSheetByName("AkunPengguna");
  if (!sheet) return [];
  return readTable(sheet, toPublicUserRow);
}

function issueCloudSession(user) {
  var token = Utilities.getUuid() + "-" + Utilities.getUuid();
  var payload = JSON.stringify({
    userId: user.id,
    username: user.username,
    role: user.role
  });
  CacheService.getScriptCache().put("sess_" + token, payload, 21600);
  return token;
}

function getCloudSession(token) {
  if (!token || typeof token !== "string") return null;
  var raw = CacheService.getScriptCache().get("sess_" + token);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

function doGet(e) {
  try {
    var ss = initSheets();
    var action = e && e.parameter && e.parameter.action ? String(e.parameter.action) : "";
    var users = listPublicUsers(ss);
    var profilRows = readTable(ss.getSheetByName("Profil"), function(r) {
      return {
        name: asText(r[0], ""),
        subtitle: asText(r[1], ""),
        address: asText(r[2], ""),
        logo: asText(r[3], "")
      };
    });

    if (action === "authStatus") {
      return jsonResponse({
        status: "success",
        authSupported: true,
        hasAccounts: users.length > 0,
        users: users,
        brand: profilRows.length > 0 ? profilRows[0] : null
      });
    }

    var data = {
      authSupported: true,
      hasAccounts: users.length > 0,
      users: users,
      brand: profilRows.length > 0 ? profilRows[0] : null,
      products: readTable(ss.getSheetByName("Produk"), function(r) {
        return {
          id: asText(r[0], ""),
          image: asText(r[1], ""),
          name: asText(r[2], "Produk"),
          category: asText(r[3], "Roti"),
          cost: Number(r[4]) || 0,
          price: Number(r[5]) || 0,
          stock: Number(r[6]) || 0,
          bom: parseJsonArray(r[7])
        };
      }),
      ingredients: readTable(ss.getSheetByName("BahanBaku"), function(r) {
        return {
          id: asText(r[0], ""),
          name: asText(r[1], "Bahan"),
          unit: asText(r[2], "gr"),
          stock: Number(r[3]) || 0,
          minStock: Number(r[4]) || 0,
          costPerUnit: Number(r[5]) || 0,
          image: r.length > 6 ? asText(r[6], "") : ""
        };
      }),
      ingredientMovements: readTable(ss.getSheetByName("MutasiBahan"), function(r) {
        return {
          id: asText(r[0], ""),
          date: asText(r[1], ""),
          ingredientId: asText(r[2], ""),
          ingredientName: asText(r[3], "Bahan"),
          unit: asText(r[4], "unit"),
          type: asText(r[5], "keluar") === "masuk" ? "masuk" : "keluar",
          source: asText(r[6], "Penyesuaian Manual"),
          qty: Number(r[7]) || 0,
          stockAfter: Number(r[8]) || 0,
          refId: asText(r[9], ""),
          note: asText(r[10], "")
        };
      }),
      purchases: readTable(ss.getSheetByName("NotaPembelian"), function(r) {
        return {
          id: asText(r[0], ""),
          date: asDateOnly(r[1], ""),
          supplier: asText(r[2], ""),
          extraFee: Number(r[3]) || 0,
          total: Number(r[4]) || 0,
          items: parseJsonArray(r[5])
        };
      }),
      productions: readTable(ss.getSheetByName("Produksi"), function(r) {
        return {
          id: asText(r[0], ""),
          date: asText(r[1], ""),
          productId: asText(r[2], ""),
          productName: asText(r[3], ""),
          qty: Number(r[4]) || 0,
          totalCost: Number(r[5]) || 0,
          poId: asText(r[6], ""),
          note: asText(r[7], ""),
          materialsUsed: parseJsonArray(r[8])
        };
      }),
      preorders: readTable(ss.getSheetByName("PreOrder"), function(r) {
        var sub = Number(r[6]) || 0;
        var disc = Number(r[7]) || 0;
        var tot = Number(r[8]) || 0;
        var ong = r.length > 13 && r[13] !== "" && r[13] !== null ? Number(r[13]) || 0 : Math.max(0, tot - Math.max(0, sub - disc));
        var st = asText(r[5], "Menunggu") || "Menunggu";
        var stockInfo = parseStockState(r.length > 14 ? r[14] : "", st);
        return {
          id: asText(r[0], ""),
          orderDate: asText(r[1], ""),
          dueDate: asDateOnly(r[2], "-"),
          customer: asText(r[3], "Pelanggan"),
          phone: asText(r[4], ""),
          status: st,
          subtotal: sub,
          discount: disc,
          shippingFee: ong,
          total: tot,
          paidAmount: Number(r[9]) || 0,
          note: asText(r[10], ""),
          items: parseJsonArray(r[11]),
          payments: parseJsonArray(r[12]),
          stockDeducted: stockInfo.stockDeducted,
          stockDeductedItems: stockInfo.stockDeductedItems,
          productionGroup: r.length > 15 ? asText(r[15], "") : ""
        };
      }),
      sales: readTable(ss.getSheetByName("TransaksiPOS"), function(r) {
        var sub = Number(r[4]) || 0;
        var disc = Number(r[5]) || 0;
        var tot = Number(r[6]) || 0;
        var ong = r.length > 8 && r[8] !== "" && r[8] !== null ? Number(r[8]) || 0 : Math.max(0, tot - Math.max(0, sub - disc));
        return {
          id: asText(r[0], ""),
          date: asText(r[1], ""),
          customer: asText(r[2], "Pelanggan Umum"),
          payment: asText(r[3], "Tunai"),
          subtotal: sub,
          discount: disc,
          shippingFee: ong,
          total: tot,
          items: parseJsonArray(r[7]),
          customerPhone: r.length > 9 ? asText(r[9], "") : ""
        };
      }),
      customers: ss.getSheetByName("Pelanggan") ? readTable(ss.getSheetByName("Pelanggan"), function(r) {
        return {
          id: asText(r[0], ""),
          name: asText(r[1], ""),
          phone: asText(r[2], ""),
          note: asText(r[3], ""),
          createdAt: asText(r[4], ""),
          updatedAt: asText(r[5], "")
        };
      }) : [],
      cashflow: readTable(ss.getSheetByName("ArusKas"), function(r) {
        return {
          id: asText(r[0], ""),
          date: asText(r[1], ""),
          type: r[2] === "keluar" ? "keluar" : "masuk",
          category: asText(r[3], "Lainnya"),
          note: asText(r[4], ""),
          amount: Number(r[5]) || 0
        };
      }),
      assets: readTable(ss.getSheetByName("Aset"), function(r) {
        return {
          id: asText(r[0], ""),
          name: asText(r[1], "Aset"),
          category: asText(r[2], "Lainnya"),
          qty: Number(r[3]) || 0,
          price: Number(r[4]) || 0,
          purchaseDate: asDateOnly(r[5], ""),
          condition: asText(r[6], "Baik"),
          location: asText(r[7], "")
        };
      })
    };
    return jsonResponse({ status: "success", data: data });
  } catch (err) {
    return jsonResponse({ status: "error", message: err.toString() });
  }
}

function doPost(e) {
  try {
    var ss = initSheets();
    var req = JSON.parse(e.postData.contents);
    var userSheet = ss.getSheetByName("AkunPengguna");

    if (req.action === "authSetupAdmin") {
      var lock = LockService.getScriptLock();
      lock.waitLock(8000);
      try {
        var existingUsers = listPublicUsers(ss);
        if (existingUsers.length > 0) {
          return jsonResponse({ status: "error", message: "Akun Owner sudah terdaftar di Google Sheets. Silakan login." });
        }
        var uName = asText(req.username, "").trim().toLowerCase();
        var fName = asText(req.fullName, "").trim();
        var pwd = asText(req.password, "");
        if (!/^[a-z0-9._-]{3,32}$/.test(uName)) {
          return jsonResponse({ status: "error", message: "Username harus 3–32 karakter huruf kecil, angka, titik, atau strip." });
        }
        if (fName.length < 2 || fName.length > 60) {
          return jsonResponse({ status: "error", message: "Nama lengkap harus 2–60 karakter." });
        }
        if (pwd.length < 6) {
          return jsonResponse({ status: "error", message: "Password minimal 6 karakter." });
        }
        var uid = "USR-" + Date.now().toString().slice(-6);
        var salt = Utilities.getUuid().replace(/-/g, "");
        var pwdHash = hashUserPassword(pwd, salt);
        var nowIso = new Date().toISOString();
        userSheet.appendRow([uid, uName, fName, "admin", salt, pwdHash, true, nowIso]);
        var adminUser = { id: uid, username: uName, fullName: fName, role: "admin", active: true, createdAt: nowIso };
        var token = issueCloudSession(adminUser);
        return jsonResponse({ status: "success", user: adminUser, token: token, users: listPublicUsers(ss) });
      } finally {
        lock.releaseLock();
      }
    }

    if (req.action === "authLogin") {
      var loginUser = asText(req.username, "").trim().toLowerCase();
      var loginPwd = asText(req.password, "");
      if (!loginUser || !loginPwd) {
        return jsonResponse({ status: "error", message: "Username dan password wajib diisi." });
      }
      var rows = userSheet.getDataRange().getValues();
      for (var i = 1; i < rows.length; i++) {
        var row = rows[i];
        if (!row[0]) continue;
        if (asText(row[1], "").trim().toLowerCase() === loginUser) {
          if (String(row[6]).toLowerCase() === "false") {
            return jsonResponse({ status: "error", message: "Akun ini sedang dinonaktifkan oleh Owner." });
          }
          var rowSalt = asText(row[4], "");
          var rowHash = asText(row[5], "");
          var checkHash = hashUserPassword(loginPwd, rowSalt);
          if (!constantTimeEqual(checkHash, rowHash)) {
            return jsonResponse({ status: "error", message: "Username atau password salah." });
          }
          var pubUser = toPublicUserRow(row);
          var sessionToken = issueCloudSession(pubUser);
          return jsonResponse({ status: "success", user: pubUser, token: sessionToken, users: listPublicUsers(ss) });
        }
      }
      return jsonResponse({ status: "error", message: "Username atau password salah." });
    }

    if (req.action === "authLogout") {
      if (req.authToken) {
        CacheService.getScriptCache().remove("sess_" + String(req.authToken));
      }
      return jsonResponse({ status: "success" });
    }

    if (req.action === "authCreateUser") {
      var createSess = getCloudSession(req.authToken);
      if (!createSess || createSess.role !== "admin") {
        return jsonResponse({ status: "error", message: "Sesi tidak valid atau bukan Owner/Admin." });
      }
      var newU = asText(req.username, "").trim().toLowerCase();
      var newF = asText(req.fullName, "").trim();
      var newRole = normalizeUserRole(asText(req.role, "kasir"));
      var newP = asText(req.password, "");
      if (!/^[a-z0-9._-]{3,32}$/.test(newU)) {
        return jsonResponse({ status: "error", message: "Username harus 3–32 karakter (huruf kecil/angka/._-)." });
      }
      if (newF.length < 2 || newF.length > 60) {
        return jsonResponse({ status: "error", message: "Nama lengkap harus 2–60 karakter." });
      }
      if (newP.length < 6) {
        return jsonResponse({ status: "error", message: "Password minimal 6 karakter." });
      }
      var curUsers = listPublicUsers(ss);
      for (var ci = 0; ci < curUsers.length; ci++) {
        if (curUsers[ci].username === newU) {
          return jsonResponse({ status: "error", message: "Username sudah digunakan." });
        }
      }
      var cid = "USR-" + Date.now().toString().slice(-6);
      var csalt = Utilities.getUuid().replace(/-/g, "");
      var chash = hashUserPassword(newP, csalt);
      var cnow = new Date().toISOString();
      userSheet.appendRow([cid, newU, newF, newRole, csalt, chash, true, cnow]);
      return jsonResponse({
        status: "success",
        user: { id: cid, username: newU, fullName: newF, role: newRole, active: true, createdAt: cnow },
        users: listPublicUsers(ss)
      });
    }

    if (req.action === "authUpdateUser") {
      var updSess = getCloudSession(req.authToken);
      if (!updSess || updSess.role !== "admin") {
        return jsonResponse({ status: "error", message: "Sesi tidak valid atau bukan Owner/Admin." });
      }
      var targetId = asText(req.targetId, "");
      var allRows = userSheet.getDataRange().getValues();
      var foundRowIdx = -1;
      var activeAdminsOther = 0;
      for (var ui = 1; ui < allRows.length; ui++) {
        var r = allRows[ui];
        if (!r[0]) continue;
        if (asText(r[0], "") === targetId) {
          foundRowIdx = ui + 1;
        } else if (normalizeUserRole(asText(r[3], "")) === "admin" && String(r[6]).toLowerCase() !== "false") {
          activeAdminsOther++;
        }
      }
      if (foundRowIdx === -1) {
        return jsonResponse({ status: "error", message: "Akun tidak ditemukan." });
      }
      var curRow = allRows[foundRowIdx - 1];
      var updName = req.fullName !== undefined ? asText(req.fullName, "").trim() : asText(curRow[2], "");
      var updRole = req.role !== undefined ? normalizeUserRole(asText(req.role, "kasir")) : normalizeUserRole(asText(curRow[3], "kasir"));
      var updActive = req.active !== undefined ? Boolean(req.active) : String(curRow[6]).toLowerCase() !== "false";
      if (updName.length < 2 || updName.length > 60) {
        return jsonResponse({ status: "error", message: "Nama lengkap harus 2–60 karakter." });
      }
      if (activeAdminsOther === 0 && (updRole !== "admin" || !updActive)) {
        return jsonResponse({ status: "error", message: "Minimal harus ada 1 akun Owner/Admin yang aktif." });
      }
      userSheet.getRange(foundRowIdx, 3, 1, 2).setValues([[updName, updRole]]);
      userSheet.getRange(foundRowIdx, 7).setValue(updActive);
      if (req.newPassword) {
        var np = asText(req.newPassword, "");
        if (np.length < 6) {
          return jsonResponse({ status: "error", message: "Password baru minimal 6 karakter." });
        }
        var nsalt = Utilities.getUuid().replace(/-/g, "");
        var nhash = hashUserPassword(np, nsalt);
        userSheet.getRange(foundRowIdx, 5, 1, 2).setValues([[nsalt, nhash]]);
      }
      return jsonResponse({ status: "success", users: listPublicUsers(ss) });
    }

    if (req.action === "authChangePassword") {
      var cpSess = getCloudSession(req.authToken);
      if (!cpSess || !cpSess.userId) {
        return jsonResponse({ status: "error", message: "Sesi login sudah berakhir. Silakan login ulang." });
      }
      var curPwd = asText(req.currentPassword, "");
      var nextPwd = asText(req.newPassword, "");
      if (nextPwd.length < 6) {
        return jsonResponse({ status: "error", message: "Password baru minimal 6 karakter." });
      }
      var cpRows = userSheet.getDataRange().getValues();
      for (var pi = 1; pi < cpRows.length; pi++) {
        var pr = cpRows[pi];
        if (asText(pr[0], "") === cpSess.userId) {
          var pSalt = asText(pr[4], "");
          var pHash = asText(pr[5], "");
          if (!constantTimeEqual(hashUserPassword(curPwd, pSalt), pHash)) {
            return jsonResponse({ status: "error", message: "Password saat ini tidak sesuai." });
          }
          var freshSalt = Utilities.getUuid().replace(/-/g, "");
          var freshHash = hashUserPassword(nextPwd, freshSalt);
          userSheet.getRange(pi + 1, 5, 1, 2).setValues([[freshSalt, freshHash]]);
          return jsonResponse({ status: "success", message: "Password berhasil diperbarui." });
        }
      }
      return jsonResponse({ status: "error", message: "Akun tidak ditemukan." });
    }

    if (req.action === "authDeleteUser") {
      var delSess = getCloudSession(req.authToken);
      if (!delSess || delSess.role !== "admin") {
        return jsonResponse({ status: "error", message: "Sesi tidak valid atau bukan Owner/Admin." });
      }
      var delId = asText(req.targetId, "");
      if (delId === delSess.userId) {
        return jsonResponse({ status: "error", message: "Tidak dapat menghapus akun yang sedang aktif dipakai." });
      }
      var delRows = userSheet.getDataRange().getValues();
      var delRowIdx = -1;
      var remAdmins = 0;
      for (var di = 1; di < delRows.length; di++) {
        var dr = delRows[di];
        if (!dr[0]) continue;
        if (asText(dr[0], "") === delId) {
          delRowIdx = di + 1;
        } else if (normalizeUserRole(asText(dr[3], "")) === "admin" && String(dr[6]).toLowerCase() !== "false") {
          remAdmins++;
        }
      }
      if (delRowIdx === -1) {
        return jsonResponse({ status: "error", message: "Akun tidak ditemukan." });
      }
      if (remAdmins === 0) {
        return jsonResponse({ status: "error", message: "Tidak dapat menghapus akun Owner/Admin terakhir." });
      }
      userSheet.deleteRow(delRowIdx);
      return jsonResponse({ status: "success", users: listPublicUsers(ss) });
    }

    if (req.action === "syncAll") {
      var p = req.payload;
      if (p.brand) {
        overwriteSheet(ss.getSheetByName("Profil"), ["Nama", "Subtitle", "Alamat", "Logo"], [
          [p.brand.name || "", p.brand.subtitle || "", p.brand.address || "", safeCell(p.brand.logo || "")]
        ]);
      }
      overwriteSheet(ss.getSheetByName("Produk"), ["ID", "FotoURL", "Nama", "Kategori", "HPP", "HargaJual", "Stok", "BOM"],
        (p.products || []).map(function(x) { return [x.id, safeCell(x.image || ""), x.name, x.category, x.cost, x.price, x.stock, JSON.stringify(x.bom || [])]; })
      );
      overwriteSheet(ss.getSheetByName("BahanBaku"), ["ID", "Nama", "Satuan", "Stok", "StokMin", "HargaSatuan", "FotoURL"],
        (p.ingredients || []).map(function(x) { return [x.id, x.name, x.unit, x.stock, x.minStock, x.costPerUnit, safeCell(x.image || "")]; })
      );
      overwriteSheet(ss.getSheetByName("MutasiBahan"), ["ID", "Tanggal", "IDBahan", "NamaBahan", "Satuan", "Tipe", "Sumber", "Jumlah", "StokAkhir", "RefID", "Catatan"],
        (p.ingredientMovements || []).map(function(x) { return [x.id, x.date, x.ingredientId, x.ingredientName, x.unit, x.type, x.source, x.qty, x.stockAfter, x.refId || "", x.note || ""]; })
      );
      overwriteSheet(ss.getSheetByName("NotaPembelian"), ["NoNota", "Tanggal", "Supplier", "Ongkir", "TotalNota", "DetailItem"],
        (p.purchases || []).map(function(x) { return [x.id, x.date, x.supplier, x.extraFee || 0, x.total, JSON.stringify(x.items || [])]; })
      );
      overwriteSheet(ss.getSheetByName("Produksi"), ["IDBatch", "Tanggal", "IDProduk", "NamaProduk", "Qty", "TotalHPP", "IDPO", "Catatan", "BahanTerpakai"],
        (p.productions || []).map(function(x) { return [x.id, x.date, x.productId, x.productName, x.qty, x.totalCost, x.poId || "", x.note, JSON.stringify(x.materialsUsed || [])]; })
      );
      overwriteSheet(ss.getSheetByName("PreOrder"), ["IDPO", "TanggalOrder", "TanggalAmbil", "Pelanggan", "NoHP", "Status", "Subtotal", "Diskon", "Total", "Terbayar", "Catatan", "DetailItem", "RiwayatBayar", "Ongkir", "StokTerpotong", "KloterProduksi"],
        (p.preorders || []).map(function(x) {
          var stockStateJson = JSON.stringify({
            deducted: Boolean(x.stockDeducted || x.status === "Selesai"),
            items: x.stockDeductedItems || null
          });
          return [x.id, x.orderDate, x.dueDate, x.customer, x.phone, x.status, x.subtotal, x.discount, x.total, x.paidAmount, x.note, JSON.stringify(x.items || []), JSON.stringify(x.payments || []), x.shippingFee || 0, stockStateJson, x.productionGroup || ""];
        })
      );
      overwriteSheet(ss.getSheetByName("TransaksiPOS"), ["NoStruk", "Tanggal", "Pelanggan", "Metode", "Subtotal", "Diskon", "Total", "DetailItem", "Ongkir", "NoHP"],
        (p.sales || []).map(function(x) { return [x.id, x.date, x.customer, x.payment, x.subtotal, x.discount, x.total, JSON.stringify(x.items || []), x.shippingFee || 0, x.customerPhone || ""]; })
      );
      overwriteSheet(ss.getSheetByName("Pelanggan"), ["ID", "Nama", "NoWA", "Catatan", "DibuatPada", "DiperbaruiPada"],
        (p.customers || []).map(function(x) { return [x.id, x.name, x.phone || "", x.note || "", x.createdAt || "", x.updatedAt || ""]; })
      );
      overwriteSheet(ss.getSheetByName("ArusKas"), ["ID", "Tanggal", "Jenis", "Kategori", "Keterangan", "Nominal"],
        (p.cashflow || []).map(function(x) { return [x.id, x.date, x.type, x.category, x.note, x.amount]; })
      );
      overwriteSheet(ss.getSheetByName("Aset"), ["ID", "Nama", "Kategori", "Qty", "HargaSatuan", "TanggalBeli", "Kondisi", "Lokasi"],
        (p.assets || []).map(function(x) { return [x.id, x.name, x.category, x.qty, x.price, x.purchaseDate, x.condition, x.location || ""]; })
      );
      return jsonResponse({ status: "success", message: "Sinkronisasi berhasil" });
    }
    return jsonResponse({ status: "error", message: "Action tidak dikenali" });
  } catch (err) {
    return jsonResponse({ status: "error", message: err.toString() });
  }
}
