export const APPS_SCRIPT_CODE = `// Kin & Krust App — Google Apps Script Backend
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
  getOrCreateSheet(ss, "PreOrder", ["IDPO", "TanggalOrder", "TanggalAmbil", "Pelanggan", "NoHP", "Status", "Subtotal", "Diskon", "Total", "Terbayar", "Catatan", "DetailItem", "RiwayatBayar", "Ongkir", "StokTerpotong"]);
  getOrCreateSheet(ss, "TransaksiPOS", ["NoStruk", "Tanggal", "Pelanggan", "Metode", "Subtotal", "Diskon", "Total", "DetailItem", "Ongkir"]);
  getOrCreateSheet(ss, "ArusKas", ["ID", "Tanggal", "Jenis", "Kategori", "Keterangan", "Nominal"]);
  getOrCreateSheet(ss, "Aset", ["ID", "Nama", "Kategori", "Qty", "HargaSatuan", "TanggalBeli", "Kondisi", "Lokasi"]);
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

function doGet(e) {
  try {
    var ss = initSheets();
    var profilRows = readTable(ss.getSheetByName("Profil"), function(r) {
      return {
        name: asText(r[0], ""),
        subtitle: asText(r[1], ""),
        address: asText(r[2], ""),
        logo: asText(r[3], "")
      };
    });
    var data = {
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
          costPerUnit: Number(r[5]) || 0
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
          stockDeductedItems: stockInfo.stockDeductedItems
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
          items: parseJsonArray(r[7])
        };
      }),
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
      overwriteSheet(ss.getSheetByName("PreOrder"), ["IDPO", "TanggalOrder", "TanggalAmbil", "Pelanggan", "NoHP", "Status", "Subtotal", "Diskon", "Total", "Terbayar", "Catatan", "DetailItem", "RiwayatBayar", "Ongkir", "StokTerpotong"],
        (p.preorders || []).map(function(x) {
          var stockStateJson = JSON.stringify({
            deducted: Boolean(x.stockDeducted || x.status === "Selesai"),
            items: x.stockDeductedItems || null
          });
          return [x.id, x.orderDate, x.dueDate, x.customer, x.phone, x.status, x.subtotal, x.discount, x.total, x.paidAmount, x.note, JSON.stringify(x.items || []), JSON.stringify(x.payments || []), x.shippingFee || 0, stockStateJson];
        })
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
`;
