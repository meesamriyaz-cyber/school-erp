import { Router } from "express";
import authenticate from "../middleware/authenticate.js";
import requireActiveTenant from "../middleware/requireActiveTenant.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import { listFeeStructures, createFeeStructure, updateFeeStructureStatus, listFeeInvoices, listOutstandingFees, createFeeInvoice, listInvoicePayments, recordFeePayment, reverseFeePayment, createBulkFeeInvoices } from "../controllers/feeController.js";

const router = Router();
router.use(authenticate, requireActiveTenant);

router.get("/structures", authorizeRoles("school_admin", "principal"), listFeeStructures);
router.post("/structures", authorizeRoles("school_admin"), createFeeStructure);
router.patch("/structures/:structureId/status", authorizeRoles("school_admin"), updateFeeStructureStatus);
router.get("/invoices", authorizeRoles("school_admin", "principal"), listFeeInvoices);
router.get("/outstanding", authorizeRoles("school_admin", "principal"), listOutstandingFees);
router.post("/invoices", authorizeRoles("school_admin"), createFeeInvoice);
router.post("/invoices/bulk", authorizeRoles("school_admin"), createBulkFeeInvoices);
router.get("/invoices/:invoiceId/payments", authorizeRoles("school_admin", "principal"), listInvoicePayments);
router.post("/invoices/:invoiceId/payments", authorizeRoles("school_admin"), recordFeePayment);
router.patch("/invoices/:invoiceId/payments/:paymentId/reverse", authorizeRoles("school_admin"), reverseFeePayment);
export default router;
