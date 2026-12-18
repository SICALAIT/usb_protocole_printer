from unittest.mock import patch

from odoo import tests

from odoo.addons.usb_protocole.controllers.log import (
    MAX_ERROR_LENGTH,
    USB_LOG_ACTIONS,
    log_usb_error,
)

# Format impose par le plan (template passe en premier argument du warning).
LOG_TEMPLATE = "USB Printer %s: %s status=%s error=%s device=(%s,%s)"


class TestUsbLogRoute(tests.TransactionCase):
    """Route /usb_protocole/log : le payload est journalise en WARNING,
    jamais d'exception au client (retour toujours True), validation
    minimale (action inconnue -> 'unknown', chaines tronquees)."""

    def test_log_usb_error_returns_true(self):
        self.assertIs(log_usb_error({
            "printer": "POS-80",
            "action": "test",
            "status": "not_paired",
            "error": "NotFoundError",
            "vendor_id": "0x0483",
            "product_id": "0x1234",
        }), True)

    def test_log_usb_error_sanitizes_payload(self):
        with patch.object(log_usb_error.__globals__["_logger"], "warning") as fake:
            log_usb_error({
                "printer": "POS-80",
                "action": "hijack",  # hors allowlist -> 'unknown'
                "error": "x" * (MAX_ERROR_LENGTH + 100),  # tronque
            })
        fake.assert_called_once()
        self.assertIn(LOG_TEMPLATE, fake.call_args[0])
        printer, action, status, error, vendor_id, product_id = fake.call_args.args[1:]
        self.assertEqual(printer, "POS-80")
        self.assertEqual(action, "unknown")
        self.assertEqual(status, "")
        self.assertEqual(len(error), MAX_ERROR_LENGTH)

    def test_log_usb_error_full_payload_format(self):
        with patch.object(log_usb_error.__globals__["_logger"], "warning") as fake:
            log_usb_error({
                "printer": "POS-80",
                "action": "pair",
                "status": "open_failed",
                "error": "boom",
                "vendor_id": "0x0483",
                "product_id": "0x1234",
            })
        self.assertEqual(fake.call_args.args, (LOG_TEMPLATE, "POS-80", "pair", "open_failed", "boom", "0x0483", "0x1234"))

    def test_log_usb_error_never_raises(self):
        self.assertIs(log_usb_error(None), True)
        self.assertIs(log_usb_error({"action": {}}), True)
        self.assertIs(log_usb_error({}), True)
        # l'action connue reste journalisee
        self.assertIn("print", USB_LOG_ACTIONS)
