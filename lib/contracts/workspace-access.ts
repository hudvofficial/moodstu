import { canAccess, type Role } from "@/types/roles";

// UI affordances only. Each server action still resolves the employee and enforces its own access check.
export function getContractWorkspaceAccess(role: Role = "viewer") {
  const contracts = canAccess(role, "contracts");
  return {
    canViewFinance: contracts && canAccess(role, "finance"),
    canManagePrinting: contracts && canAccess(role, "printing"),
    canSellInventory: contracts && canAccess(role, "inventory"),
    canViewCrm: contracts && canAccess(role, "crm"),
    // Matches requireContractDestructiveAccess, including updateContractStatus and event deletion.
    canManageLifecycle: contracts && (role === "admin" || role === "manager"),
  };
}
