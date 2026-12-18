from odoo import tests
from odoo.exceptions import ValidationError


class TestPosPrinterUsb(tests.TransactionCase):
    def test_usb_receipt_only(self):
        with self.assertRaises(ValidationError):
            self.env['pos.printer'].create({'name': 'Usb 1', 'printer_type': 'usb', 'use_type': 'preparation'})

    def test_usb_receipt_accepted(self):
        printer = self.env['pos.printer'].create({'name': 'Pos-80', 'printer_type': 'usb', 'use_type': 'receipt'})
        self.assertTrue(printer.id)

    def test_usb_load_pos_data_fields(self):
        fields = self.env['pos.printer']._load_pos_data_fields(self.env['pos.config'])
        for field in ['usb_vendor_id', 'usb_product_id', 'usb_serial', 'usb_product_name']:
            self.assertIn(field, fields)
