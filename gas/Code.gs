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
  getOrCreateSheet(ss, "BahanBaku", ["ID", "Nama", "Satuan", "Stok", "StokMin", "HargaSatuan"]);
  getOrCreateSheet(ss, "NotaPembelian", ["NoNota", "Tanggal", "Supplier", "Ongkir", "TotalNota", "DetailItem"]);
  getOrCreateSheet(ss, "Produksi", ["IDBatch", "Tanggal", "IDProduk", "NamaProduk", "Qty", "TotalHPP", "IDPO", "Catatan", "BahanTerpakai"]);
  getOrCreateSheet(ss, "PreOrder", ["IDPO", "TanggalOrder", "TanggalAmbil", "Pelanggan", "NoHP", "Status", "Subtotal", "Diskon", "Total", "Terbayar", "Catatan", "DetailItem", "RiwayatBayar", "Ongkir"]);
  getOrCreateSheet(ss, "TransaksiPOS", ["NoStruk", "Tanggal", "Pelanggan", "Metode", "Subtotal", "Diskon", "Total", "DetailItem", "Ongkir"]);
  getOrCreateSheet(ss, "ArusKas", ["ID", "Tanggal", "Jenis", "Kategori", "Keterangan", "Nominal"]);
  getOrCreateSheet(ss, "Aset", ["ID", "Nama", "Kategori", "Qty", "HargaSatuan", "TanggalBeli", "Kondisi", "Lokasi"]);
  return ss;
}

function safeCell(val) {
  var s = val == null ? "" : String(val);
  return s.length > 49000 ? "" : s;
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

function readTable(sheet, mapper) {
  var rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return [];
  return rows.slice(1).filter(function(r) { return r[0] !== ""; }).map(mapper);
}

function overwriteSheet(sheet, headers, rows) {
  sheet.clearContents();
  sheet.appendRow(headers);
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
  }
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try {
    var ss = initSheets();
    var profilRows = readTable(ss.getSheetByName("Profil"), function(r) {
      return { name: String(r[0] || ""), subtitle: String(r[1] || ""), address: String(r[2] || ""), logo: String(r[3] || "") };
    });
    var data = {
      brand: profilRows.length > 0 ? profilRows[0] : null,
      products: readTable(ss.getSheetByName("Produk"), function(r) {
        return { id: String(r[0]), image: r[1], name: r[2], category: r[3], cost: Number(r[4]), price: Number(r[5]), stock: Number(r[6]), bom: parseJsonArray(r[7]) };
      }),
      ingredients: readTable(ss.getSheetByName("BahanBaku"), function(r) {
        return { id: String(r[0]), name: r[1], unit: r[2], stock: Number(r[3]), minStock: Number(r[4]), costPerUnit: Number(r[5]) };
      }),
      purchases: readTable(ss.getSheetByName("NotaPembelian"), function(r) {
        return { id: String(r[0]), date: r[1], supplier: r[2], extraFee: Number(r[3]), total: Number(r[4]), items: parseJsonArray(r[5]) };
      }),
      productions: readTable(ss.getSheetByName("Produksi"), function(r) {
        return { id: String(r[0]), date: r[1], productId: String(r[2]), productName: r[3], qty: Number(r[4]), totalCost: Number(r[5]), poId: String(r[6] || ""), note: r[7], materialsUsed: parseJsonArray(r[8]) };
      }),
      preorders: readTable(ss.getSheetByName("PreOrder"), function(r) {
        var sub = Number(r[6]);
        var disc = Number(r[7]);
        var tot = Number(r[8]);
        var ong = r.length > 13 && r[13] !== "" && r[13] !== null ? Number(r[13]) : Math.max(0, tot - Math.max(0, sub - disc));
        return { id: String(r[0]), orderDate: r[1], dueDate: r[2], customer: r[3], phone: String(r[4]), status: r[5], subtotal: sub, discount: disc, shippingFee: ong, total: tot, paidAmount: Number(r[9]), note: r[10], items: parseJsonArray(r[11]), payments: parseJsonArray(r[12]) };
      }),
      sales: readTable(ss.getSheetByName("TransaksiPOS"), function(r) {
        var sub = Number(r[4]);
        var disc = Number(r[5]);
        var tot = Number(r[6]);
        var ong = r.length > 8 && r[8] !== "" && r[8] !== null ? Number(r[8]) : Math.max(0, tot - Math.max(0, sub - disc));
        return { id: String(r[0]), date: r[1], customer: r[2], payment: r[3], subtotal: sub, discount: disc, shippingFee: ong, total: tot, items: parseJsonArray(r[7]) };
      }),
      cashflow: readTable(ss.getSheetByName("ArusKas"), function(r) {
        return { id: String(r[0]), date: r[1], type: r[2], category: r[3], note: r[4], amount: Number(r[5]) };
      }),
      assets: readTable(ss.getSheetByName("Aset"), function(r) {
        return { id: String(r[0]), name: r[1], category: r[2], qty: Number(r[3]), price: Number(r[4]), purchaseDate: r[5], condition: r[6], location: r[7] };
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
      overwriteSheet(ss.getSheetByName("BahanBaku"), ["ID", "Nama", "Satuan", "Stok", "StokMin", "HargaSatuan"],
        (p.ingredients || []).map(function(x) { return [x.id, x.name, x.unit, x.stock, x.minStock, x.costPerUnit]; })
      );
      overwriteSheet(ss.getSheetByName("NotaPembelian"), ["NoNota", "Tanggal", "Supplier", "Ongkir", "TotalNota", "DetailItem"],
        (p.purchases || []).map(function(x) { return [x.id, x.date, x.supplier, x.extraFee || 0, x.total, JSON.stringify(x.items || [])]; })
      );
      overwriteSheet(ss.getSheetByName("Produksi"), ["IDBatch", "Tanggal", "IDProduk", "NamaProduk", "Qty", "TotalHPP", "IDPO", "Catatan", "BahanTerpakai"],
        (p.productions || []).map(function(x) { return [x.id, x.date, x.productId, x.productName, x.qty, x.totalCost, x.poId || "", x.note, JSON.stringify(x.materialsUsed || [])]; })
      );
      overwriteSheet(ss.getSheetByName("PreOrder"), ["IDPO", "TanggalOrder", "TanggalAmbil", "Pelanggan", "NoHP", "Status", "Subtotal", "Diskon", "Total", "Terbayar", "Catatan", "DetailItem", "RiwayatBayar", "Ongkir"],
        (p.preorders || []).map(function(x) { return [x.id, x.orderDate, x.dueDate, x.customer, x.phone, x.status, x.subtotal, x.discount, x.total, x.paidAmount, x.note, JSON.stringify(x.items || []), JSON.stringify(x.payments || []), x.shippingFee || 0]; })
      );
      overwriteSheet(ss.getSheetByName("TransaksiPOS"), ["NoStruk", "Tanggal", "Pelanggan", "Metode", "Subtotal", "Diskon", "Total", "DetailItem", "Ongkir"],
        (p.sales || []).map(function(x) { return [x.id, x.date, x.customer, x.payment, x.subtotal, x.discount, x.total, JSON.stringify(x.items || []), x.shippingFee || 0]; })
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
