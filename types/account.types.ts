export type AccountStatus = "ACTIVE" | "DELETED";

export interface CreateAccountRequest {
  accountName: string;
  bankName: string;
  accountNumber: string | null;
  initialBalance: number;
}

export interface UpdateAccountRequest {
  accountName: string;
  bankName: string;
  accountNumber?: string | null;
}

export interface Account {
  accountId: string;
  accountName: string;
  bankName: string;
  accountNumber: string | null;
  initialBalance: number;
  currentBalance: number;
  currency: string;
  status: AccountStatus;
}

export interface AccountDetail {
  accountId: string;
  currentBalance: number;
  currency: string;
  status: AccountStatus;
  bankName: string;
  accountNumber: string | null;
  createdAt: string;
  accountName?: string;
  initialBalance?: number;
}

export interface Pagination {
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface AccountList {
  summary: { totalBalance: number; activeCount: number; deletedCount: number; currency: string };
  items: Array<Omit<Account, "initialBalance">>;
  pagination: Pagination;
}

export interface Adjustment {
  adjustmentId: string;
  accountId?: string;
  previousBalance: number;
  targetBalance: number;
  adjustmentAmount: number;
  currentBalance?: number;
  reason: string | null;
  transactionDate: string;
  createdAt: string;
}

export interface AccountTransactionHistoryItem {
  transactionId: string;
  transactionDate: string;
  createdAt: string;
  transactionType: string;
  direction: "MONEY_IN" | "MONEY_OUT";
  amount: number;
  description: string | null;
  /** Required by URD ACC-06 but missing from the contract (ACC-OPEN-005 / KAN-222). */
  balanceAfter?: number;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  errorCode: string;
  fieldErrors?: Array<{ field: string; message: string }>;
}
