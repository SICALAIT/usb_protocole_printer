import { describe, expect, test } from "@odoo/hoot";
import { patchWithCleanup } from "@web/../tests/web_test_helpers";

import { WebUsbEscposDevice } from "../src/app/utils/webusb_printer";
import { FakeUsbDevice, FakeUsbEndpoint, FakeUsbInterface } from "./fake_usb_device";

describe.current.tags("headless");

const PRINTER_RECORD = {
    name: "POS-80",
    usb_vendor_id: "0x0483",
    usb_product_id: "0x1234",
    usb_serial: false,
};

const fakeBulkDevice = (interfaces) =>
    new FakeUsbDevice({
        vendorId: 1155,
        productId: 4660,
        serialNumber: "SN1",
        productName: "POS-80",
        interfaces,
    });

const bulkOut = (endpointNumber) =>
    new FakeUsbEndpoint({ endpointNumber, type: "bulk", direction: "out" });

test("composeTestPage builds an ESC/POS test page", () => {
    const page = WebUsbEscposDevice.composeTestPage("Pos-80");

    expect(Array.from(page.slice(0, 2))).toEqual([0x1b, 0x40]);
    expect(Array.from(page.slice(-3))).toEqual([0x1d, 0x56, 0x01]);
    const text = new TextDecoder().decode(page);
    expect(text).toContain("TEST USB PRINTER");
    expect(text).toContain("Pos-80");
    expect(text).toContain("CONNEXION OK");
    // ASCII pur : chaque octet doit être <= 0x7e (les octets < 0x20 sont des
    // commandes ESC/POS et des LF légitimes).
    for (const byte of Array.from(page)) {
        expect(byte).toBeLessThanOrEqual(0x7e);
    }
});

test("identity maps device ids to lowercase hex strings", () => {
    const device = {
        vendorId: 1155,
        productId: 4660,
        serialNumber: "SN1",
        productName: "POS-80",
    };
    expect(WebUsbEscposDevice.identity(device)).toEqual({
        vendorId: "0x0483",
        productId: "0x1234",
        serial: "SN1",
        productName: "POS-80",
    });
    delete device.productName;
    expect(WebUsbEscposDevice.identity(device).productName).toBe(false);
    expect(
        WebUsbEscposDevice.identity({ vendorId: 1155, productId: 4660, serialNumber: "SN1" }).serial
    ).toBe(false);
    expect(
        WebUsbEscposDevice.identity({ vendorId: 1155, productId: 4660 }).productName
    ).toBe(false);
});

test("matchPrinterRecord matches vendor/product ids and optional serial", () => {
    const identity = WebUsbEscposDevice.identity({
        vendorId: 1155,
        productId: 4660,
        serialNumber: "SN1",
        productName: "POS-80",
    });
    expect(WebUsbEscposDevice.matchPrinterRecord({ ...PRINTER_RECORD }, identity)).toBe(true);
    expect(
        WebUsbEscposDevice.matchPrinterRecord({ ...PRINTER_RECORD, usb_product_id: "0x9999" }, identity)
    ).toBe(false);
    expect(
        WebUsbEscposDevice.matchPrinterRecord({ ...PRINTER_RECORD, usb_serial: "X" }, identity)
    ).toBe(false);
    expect(
        WebUsbEscposDevice.matchPrinterRecord({ ...PRINTER_RECORD }, {
            vendorId: "0x0483",
            productId: "0x1234",
            serial: false,
            productName: false,
        })
    ).toBe(true);
    expect(WebUsbEscposDevice.matchPrinterRecord({}, identity)).toBe(false);
    expect(
        WebUsbEscposDevice.matchPrinterRecord({ ...PRINTER_RECORD }, { vendorId: null, productId: null })
    ).toBe(false);
});

test("open claims the first interface providing a bulk out endpoint", async () => {
    const device = fakeBulkDevice([
        new FakeUsbInterface({ interfaceNumber: 0, interfaceClass: 7, endpoints: [] }),
        new FakeUsbInterface({
            interfaceNumber: 1,
            interfaceClass: 0xff,
            endpoints: [bulkOut(1)],
        }),
    ]);

    expect(await WebUsbEscposDevice.open(device)).toBe(true);
    expect(device.opened).toBe(true);
    expect(device.claimedInterface).toBe(1);
});

test("open fails on a device without bulk out endpoint", async () => {
    const device = fakeBulkDevice([
        new FakeUsbInterface({
            interfaceNumber: 0,
            interfaceClass: 0xff,
            endpoints: [new FakeUsbEndpoint({ endpointNumber: 2, type: "interrupt", direction: "in" })],
        }),
    ]);

    expect(await WebUsbEscposDevice.open(device)).toBe(false);
    expect(device.claimedInterface).toBeNull();
    expect(device.opened).toBe(false);
});

test("printTestPage returns not_paired when no authorized device matches", async () => {
    patchWithCleanup(navigator, { usb: { getDevices: async () => [] } });

    const result = await WebUsbEscposDevice.printTestPage(PRINTER_RECORD, {});

    expect(result).toEqual({ ok: false, status: "not_paired" });
});

test("printTestPage prints on the provided device and closes it", async () => {
    const device = fakeBulkDevice([
        new FakeUsbInterface({
            interfaceNumber: 0,
            interfaceClass: 0xff,
            endpoints: [bulkOut(1)],
        }),
    ]);

    const result = await WebUsbEscposDevice.printTestPage(PRINTER_RECORD, { device });

    expect(result).toEqual({ ok: true, status: "printed" });
    const text = device.sent
        .map((chunk) => new TextDecoder().decode(new Uint8Array(chunk)))
        .join("");
    expect(text).toContain("CONNEXION OK");
    expect(device.closeCount).toBe(1);
    expect(device.opened).toBe(false);
    expect(device.claimedInterface).toBeNull();
});
