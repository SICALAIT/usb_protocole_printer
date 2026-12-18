import { describe, expect, test } from "@odoo/hoot";
import { patchWithCleanup } from "@web/../tests/web_test_helpers";

import { ConnectUsbPrinter } from "../src/backend/connect_usb_printer/connect_usb_printer";

describe.current.tags("headless");

/**
 * Instance « légère » : méthodes seules, sans OWL env. On branche un
 * faux NotificationPlugin qui enregistre les notifications émises.
 */
const makeLightWidget = () => {
    const notifications = [];
    const widget = Object.create(ConnectUsbPrinter.prototype);
    widget.notification = { add: (message, options) => notifications.push({ message, options }) };
    return { widget, notifications };
};

test("checkCompatible fails without navigator.usb", () => {
    const { widget, notifications } = makeLightWidget();
    patchWithCleanup(window, { isSecureContext: true });
    patchWithCleanup(navigator, { usb: undefined });

    const compatible = widget.checkCompatible();

    expect(compatible).toBe(false);
    expect(notifications).toHaveLength(1);
    expect(notifications[0].options.type).toBe("danger");
});

test("checkCompatible fails without a secure context", () => {
    const { widget, notifications } = makeLightWidget();
    patchWithCleanup(window, { isSecureContext: false });
    patchWithCleanup(navigator, { usb: { requestDevice: async () => null } });

    const compatible = widget.checkCompatible();

    expect(compatible).toBe(false);
    expect(notifications).toHaveLength(1);
    expect(notifications[0].options.type).toBe("danger");
});

test("checkCompatible succeeds in a secure context with WebUSB", () => {
    const { widget, notifications } = makeLightWidget();
    patchWithCleanup(window, { isSecureContext: true });
    patchWithCleanup(navigator, { usb: { requestDevice: async () => null } });

    const compatible = widget.checkCompatible();

    expect(compatible).toBe(true);
    expect(notifications).toHaveLength(0);
});
