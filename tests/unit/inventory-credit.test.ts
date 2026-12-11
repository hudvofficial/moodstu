import assert from "node:assert/strict";
import { creditFilterLabels, creditFilters, parseCreditVnd } from "@/lib/inventory-credit";
import { readLedgerNumber } from "@/lib/finance-utils";

describe("bán thiệp ghi nợ", () => {
  it("bỏ dấu nhóm hợp lệ và giữ trống/lỗi", () => {
    assert.equal(parseCreditVnd("1.200.000"), 1200000);
    assert.equal(parseCreditVnd("1200000"), 1200000);
    assert.equal(parseCreditVnd(""), undefined);
    assert.equal(parseCreditVnd("12.34"), undefined);
    assert.equal(parseCreditVnd("1.000.000.000.000.0"), undefined);
  });

  it("sổ tiền được âm, asNumber thì không", () => {
    assert.equal(readLedgerNumber(-100000), -100000);
    assert.equal(readLedgerNumber(null), 0);
  });

  it("mọi bộ lọc có nhãn cho giao diện", () => {
    for (const key of creditFilters) assert.equal(typeof creditFilterLabels[key], "string");
  });
});
