// ====== Default Chart of Accounts.
// signUp-er somoy protita tenant-e ei gulo toiri hoy (system role-er moto).
//
// `systemKey` ta-i asol jinis — journalPosting.js ei key die account khuje pay.
// Tai user account-er naam/code palte parbe, kintu posting vangbe na.

const ACCOUNT_TYPES = ['asset', 'liability', 'equity', 'income', 'expense']

// ====== type onujayi kon dik e balance bare
// asset/expense → debit barale bare | liability/equity/income → credit barale bare
const NORMAL_BALANCE = {
    asset: 'debit',
    expense: 'debit',
    liability: 'credit',
    equity: 'credit',
    income: 'credit',
}

const DEFAULT_ACCOUNTS = [
    // ====== 1000 — Asset
    { code: '1000', name: 'Assets', nameBn: 'সম্পদ', type: 'asset', isGroup: true },
    { code: '1100', name: 'Current Assets', nameBn: 'চলতি সম্পদ', type: 'asset', isGroup: true, parent: '1000' },
    { code: '1110', name: 'Cash in Hand', nameBn: 'হাতে নগদ', type: 'asset', parent: '1100', systemKey: 'cash' },
    { code: '1120', name: 'Bank Account', nameBn: 'ব্যাংক হিসাব', type: 'asset', parent: '1100', systemKey: 'bank' },
    { code: '1130', name: 'Mobile Banking', nameBn: 'মোবাইল ব্যাংকিং', type: 'asset', parent: '1100', systemKey: 'mobileBanking' },
    { code: '1140', name: 'Accounts Receivable', nameBn: 'প্রাপ্য হিসাব', type: 'asset', parent: '1100', systemKey: 'accountsReceivable' },
    { code: '1200', name: 'Fixed Assets', nameBn: 'স্থায়ী সম্পদ', type: 'asset', isGroup: true, parent: '1000' },
    { code: '1210', name: 'Land & Building', nameBn: 'জমি ও ভবন', type: 'asset', parent: '1200', systemKey: 'landBuilding' },
    { code: '1220', name: 'Furniture & Equipment', nameBn: 'আসবাব ও সরঞ্জাম', type: 'asset', parent: '1200' },

    // ====== 2000 — Liability
    { code: '2000', name: 'Liabilities', nameBn: 'দায়', type: 'liability', isGroup: true },
    { code: '2100', name: 'Current Liabilities', nameBn: 'চলতি দায়', type: 'liability', isGroup: true, parent: '2000' },
    { code: '2110', name: 'Accounts Payable', nameBn: 'প্রদেয় হিসাব', type: 'liability', parent: '2100', systemKey: 'accountsPayable' },
    { code: '2120', name: 'Advance from Tenants', nameBn: 'ভাড়াটিয়ার অগ্রিম', type: 'liability', parent: '2100', systemKey: 'tenantAdvance' },
    { code: '2130', name: 'Security Deposit Payable', nameBn: 'ফেরতযোগ্য জামানত', type: 'liability', parent: '2100', systemKey: 'securityDeposit' },
    { code: '2140', name: 'Advance from Buyers', nameBn: 'ক্রেতার অগ্রিম', type: 'liability', parent: '2100', systemKey: 'buyerAdvance' },
    { code: '2150', name: 'Salary Payable', nameBn: 'প্রদেয় বেতন', type: 'liability', parent: '2100', systemKey: 'salaryPayable' },
    { code: '2160', name: 'VAT & Tax Payable', nameBn: 'প্রদেয় ভ্যাট ও কর', type: 'liability', parent: '2100', systemKey: 'taxPayable' },
    { code: '2200', name: 'Long Term Liabilities', nameBn: 'দীর্ঘমেয়াদি দায়', type: 'liability', isGroup: true, parent: '2000' },
    { code: '2210', name: 'Bank Loan', nameBn: 'ব্যাংক ঋণ', type: 'liability', parent: '2200', systemKey: 'bankLoan' },

    // ====== 3000 — Equity
    { code: '3000', name: 'Equity', nameBn: 'মূলধন', type: 'equity', isGroup: true },
    { code: '3010', name: 'Owner Capital', nameBn: 'মালিকের মূলধন', type: 'equity', parent: '3000', systemKey: 'ownerCapital' },
    { code: '3020', name: 'Owner Drawings', nameBn: 'মালিকের উত্তোলন', type: 'equity', parent: '3000', systemKey: 'ownerDrawings' },
    { code: '3030', name: 'Retained Earnings', nameBn: 'সঞ্চিত মুনাফা', type: 'equity', parent: '3000', systemKey: 'retainedEarnings' },

    // ====== 4000 — Income
    { code: '4000', name: 'Income', nameBn: 'আয়', type: 'income', isGroup: true },
    { code: '4010', name: 'Rent Income', nameBn: 'ভাড়া আয়', type: 'income', parent: '4000', systemKey: 'rentIncome' },
    { code: '4020', name: 'Service Charge Income', nameBn: 'সার্ভিস চার্জ আয়', type: 'income', parent: '4000', systemKey: 'serviceChargeIncome' },
    { code: '4030', name: 'Utility Recovery', nameBn: 'ইউটিলিটি আদায়', type: 'income', parent: '4000', systemKey: 'utilityIncome' },
    { code: '4040', name: 'Property Sales Income', nameBn: 'সম্পত্তি বিক্রয় আয়', type: 'income', parent: '4000', systemKey: 'salesIncome' },
    { code: '4050', name: 'Late Fee Income', nameBn: 'বিলম্ব জরিমানা আয়', type: 'income', parent: '4000', systemKey: 'lateFeeIncome' },
    { code: '4090', name: 'Other Income', nameBn: 'অন্যান্য আয়', type: 'income', parent: '4000', systemKey: 'otherIncome' },

    // ====== 5000 — Expense
    { code: '5000', name: 'Expenses', nameBn: 'ব্যয়', type: 'expense', isGroup: true },
    { code: '5010', name: 'Maintenance & Repair', nameBn: 'রক্ষণাবেক্ষণ ও মেরামত', type: 'expense', parent: '5000', systemKey: 'maintenanceExpense' },
    { code: '5020', name: 'Utility Bills', nameBn: 'ইউটিলিটি বিল', type: 'expense', parent: '5000', systemKey: 'utilityExpense' },
    { code: '5030', name: 'Salary & Wages', nameBn: 'বেতন ও মজুরি', type: 'expense', parent: '5000', systemKey: 'salaryExpense' },
    { code: '5040', name: 'Security & Cleaning', nameBn: 'নিরাপত্তা ও পরিচ্ছন্নতা', type: 'expense', parent: '5000', systemKey: 'securityExpense' },
    { code: '5050', name: 'Office & Admin', nameBn: 'অফিস ও প্রশাসনিক', type: 'expense', parent: '5000', systemKey: 'adminExpense' },
    { code: '5060', name: 'Marketing & Advertising', nameBn: 'বিপণন ও বিজ্ঞাপন', type: 'expense', parent: '5000', systemKey: 'marketingExpense' },
    { code: '5070', name: 'Agent Commission', nameBn: 'দালালি কমিশন', type: 'expense', parent: '5000', systemKey: 'commissionExpense' },
    { code: '5080', name: 'Government Fees & Tax', nameBn: 'সরকারি ফি ও কর', type: 'expense', parent: '5000', systemKey: 'taxExpense' },
    { code: '5090', name: 'Bank Charges & Interest', nameBn: 'ব্যাংক চার্জ ও সুদ', type: 'expense', parent: '5000', systemKey: 'bankCharges' },
    { code: '5100', name: 'Bad Debt Written Off', nameBn: 'অনাদায়ী পাওনা অবলোপন', type: 'expense', parent: '5000', systemKey: 'badDebt' },
    { code: '5900', name: 'Other Expenses', nameBn: 'অন্যান্য ব্যয়', type: 'expense', parent: '5000', systemKey: 'otherExpense' },
]

// ====== payment.method → kon account e taka dhukbe
const PAYMENT_METHOD_ACCOUNT = {
    cash: 'cash',
    cheque: 'bank',
    bank: 'bank',
    card: 'bank',
    bkash: 'mobileBanking',
    nagad: 'mobileBanking',
    rocket: 'mobileBanking',
    adjustment: 'cash',
}

// ====== maintenance.category → kon khoroch-er khatay
const MAINTENANCE_CATEGORY_ACCOUNT = {
    electrical: 'maintenanceExpense',
    plumbing: 'maintenanceExpense',
    lift: 'maintenanceExpense',
    generator: 'maintenanceExpense',
    civil: 'maintenanceExpense',
    cleaning: 'securityExpense',
    security: 'securityExpense',
    other: 'maintenanceExpense',
}

module.exports = {
    ACCOUNT_TYPES,
    NORMAL_BALANCE,
    DEFAULT_ACCOUNTS,
    PAYMENT_METHOD_ACCOUNT,
    MAINTENANCE_CATEGORY_ACCOUNT,
}
