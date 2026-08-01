// ====== Server-side i18n (Decision 7)
// API response-er `message` client-ei dekhano hoy, tai message gulo-o bilingual hote hobe.
// Controller e hardcoded string likhbo na — sob somoy req.t('key') use korbo.

const SUPPORTED = ['bn', 'en']
const FALLBACK = 'en'

const messages = {
    en: {
        // ====== Common
        'common.serverError': 'Internal server error',
        'common.notFound': 'Not found',
        'common.created': 'Created successfully',
        'common.updated': 'Updated successfully',
        'common.deleted': 'Deleted successfully',
        'common.fetched': 'Fetched successfully',
        'common.apiRunning': 'API is running 🚀',
        'common.invalidLanguage': 'Unsupported language',

        // ====== Auth
        'auth.fullNameRequired': 'Full name is required',
        'auth.emailRequired': 'Email is required',
        'auth.passwordRequired': 'Password is required',
        'auth.passwordTooShort': 'Password must be at least 6 characters',
        'auth.emailInvalid': 'Please enter a valid email address',
        'auth.emailAndPasswordRequired': 'Email and password are required',
        'auth.userExists': 'An account with this email already exists',
        'auth.registered': 'Registration successful. Please check your email for the OTP.',
        'auth.otpRequired': 'OTP is required',
        'auth.otpInvalid': 'The OTP you entered is incorrect',
        'auth.otpExpired': 'This OTP has expired. Please request a new one.',
        'auth.otpSent': 'A new OTP has been sent to your email',
        'auth.verified': 'Email verified successfully',
        'auth.alreadyVerified': 'This account is already verified',
        'auth.invalidCredentials': 'Invalid email or password',
        'auth.notVerified': 'Please verify your email first',
        'auth.loginSuccess': 'Login successful',
        'auth.logoutSuccess': 'Logged out successfully',
        'auth.profileFetched': 'Profile fetched successfully',
        'auth.languageUpdated': 'Language preference updated',
        'auth.accountDisabled': 'This account has been disabled. Please contact your administrator.',

        // ====== Authorization
        'authz.unauthorized': 'Unauthorized. Please login.',
        'authz.userNotFound': 'User not found',
        'authz.invalidToken': 'Invalid or expired token',
        'authz.forbidden': 'Access denied. You do not have permission for this action.',
        'authz.tenantMissing': 'No organization is linked to this account',
        'authz.tenantInactive': 'This organization is inactive',

        // ====== Tenant
        'tenant.nameRequired': 'Organization name is required',
        'tenant.created': 'Organization created successfully',

        // ====== Party
        'party.nameRequired': 'Name is required',
        'party.notFound': 'This person or organization was not found',
        'party.invalidType': 'Invalid party type: {type}',
        'party.phoneExists': 'This phone number is already saved under "{name}"',
        'party.duplicate': 'A record with these details already exists',
        'party.created': 'Saved successfully',
        'party.updated': 'Updated successfully',
        'party.deleted': 'Removed successfully',
        'party.hasDue': 'This person has an outstanding balance and cannot be removed',

        // ====== Property
        'property.nameRequired': 'Property name is required',
        'property.notFound': 'Property not found',
        'property.duplicate': 'A property with this code already exists',
        'property.notAnOwner': '"{name}" is not marked as an owner',
        'property.created': 'Property added successfully',
        'property.updated': 'Property updated successfully',
        'property.deleted': 'Property removed successfully',
        'property.hasOccupiedUnits': 'This property has {count} occupied unit(s) and cannot be removed',

        // ====== Unit
        'unit.notFound': 'Unit not found',
        'unit.propertyRequired': 'Please select a property',
        'unit.unitNoRequired': 'Unit number is required',
        'unit.duplicate': 'Unit "{unitNo}" already exists in this property',
        'unit.duplicateCode': 'A unit with this code already exists',
        'unit.created': 'Unit added successfully',
        'unit.updated': 'Unit updated successfully',
        'unit.deleted': 'Unit removed successfully',
        'unit.cannotDeleteOccupied': 'This unit is occupied and cannot be removed',
        'unit.bulkRangeRequired': 'Please provide the top floor and units per floor',
        'unit.bulkRangeInvalid': 'Top floor cannot be lower than the starting floor',
        'unit.bulkTooManyLetters': 'Letter naming supports up to 26 units per floor',
        'unit.bulkTooMany': 'You can create at most {max} units at a time',
        'unit.bulkAllExist': 'All of these units already exist',
        'unit.bulkCreated': '{count} unit(s) created successfully',

        // ====== Lease
        'lease.notFound': 'Lease not found',
        'lease.unitRequired': 'Please select a unit',
        'lease.partyRequired': 'Please select a tenant',
        'lease.datesRequired': 'Start and end date are both required',
        'lease.endBeforeStart': 'End date must be after the start date',
        'lease.rentRequired': 'Rent amount is required',
        'lease.unitNotVacant': 'Unit "{unitNo}" is not vacant',
        'lease.duplicate': 'A lease with this code already exists',
        'lease.created': 'Lease created successfully',
        'lease.updated': 'Lease updated successfully',
        'lease.notEditable': 'A terminated or renewed lease cannot be edited',
        'lease.lockedAfterBilling': 'Rent and dates cannot be changed — {count} invoice(s) already issued',
        'lease.notActive': 'Only an active lease can be terminated',
        'lease.terminated': 'Lease terminated and the unit is now vacant',
        'lease.notRenewable': 'Only an active or expired lease can be renewed',
        'lease.renewed': 'Lease renewed successfully',

        // ====== Rent invoice
        'rent.notFound': 'Invoice not found',
        'rent.leaseRequired': 'Please select a lease',
        'rent.invalidMonth': 'Month must be in YYYY-MM format',
        'rent.alreadyBilled': 'An invoice for {month} already exists for this lease',
        'rent.outsideLeasePeriod': '{month} falls outside this lease period',
        'rent.duplicate': 'This invoice already exists',
        'rent.created': 'Invoice created successfully',
        'rent.updated': 'Invoice updated successfully',
        'rent.generated': '{count} invoice(s) generated for {month}',
        'rent.isCancelled': 'This invoice is cancelled',
        'rent.alreadyCancelled': 'This invoice is already cancelled',
        'rent.hasPayment': 'Cancel the payment first — this invoice already has money against it',
        'rent.belowPaid': 'Total cannot be less than the amount already paid ({paid})',
        'rent.cancelled': 'Invoice cancelled successfully',
        'rent.overdueScanned': '{count} overdue invoice(s) found',

        // ====== Payment
        'payment.notFound': 'Payment not found',
        'payment.partyRequired': 'Please select a person',
        'payment.amountRequired': 'Amount must be greater than zero',
        'payment.unknownRefType': 'Unknown bill type: {type}',
        'payment.billNotFound': 'The bill was not found',
        'payment.billPartyMismatch': 'Bill {code} belongs to a different person',
        'payment.billCancelled': 'Bill {code} is cancelled',
        'payment.allocationInvalid': 'Invalid amount applied to bill {code}',
        'payment.allocationTooLarge': 'Bill {code} only has {due} outstanding',
        'payment.allocationExceedsAmount': 'Applied amounts exceed the payment amount',
        'payment.collected': 'Payment recorded successfully',
        'payment.cancelled': 'Payment cancelled successfully',
        'payment.alreadyCancelled': 'This payment is already cancelled',

        // ====== Ledger
        'ledger.amountRequired': 'Amount is required',
        'ledger.reasonRequired': 'A reason is required for an adjustment',
        'ledger.openingExists': 'An opening balance has already been posted for this person',
        'ledger.openingPosted': 'Opening balance posted successfully',
        'ledger.adjustmentPosted': 'Adjustment posted successfully',

        // ====== Billing labels (pack contract)
        'billing.rentInvoice': 'Rent invoice',
        'billing.installment': 'Installment',

        // ====== Booking
        'booking.notFound': 'Booking not found',
        'booking.unitRequired': 'Please select a unit',
        'booking.partyRequired': 'Please select a buyer',
        'booking.priceRequired': 'Sale price is required',
        'booking.unitNotAvailable': 'Unit "{unitNo}" is not available for sale',
        'booking.discountTooLarge': 'Discount cannot be equal to or more than the sale price',
        'booking.downPaymentTooLarge': 'Down payment cannot exceed the payable amount',
        'booking.installmentCountRequired': 'Please enter how many installments',
        'booking.tooManyInstallments': 'At most 240 installments are allowed',
        'booking.duplicate': 'A booking with this code already exists',
        'booking.created': 'Booking created successfully',
        'booking.isCancelled': 'This booking is cancelled',
        'booking.alreadyCancelled': 'This booking is already cancelled',
        'booking.alreadyHandedOver': 'This unit has already been handed over',
        'booking.cannotCancelHandedOver': 'A handed-over booking cannot be cancelled',
        'booking.outstandingBeforeHandover': '{amount} is still outstanding — clear it or confirm to hand over anyway',
        'booking.handedOver': 'Handover completed successfully',
        'booking.cancelled': 'Booking cancelled successfully',

        // ====== Installment
        'installment.notFound': 'Installment not found',
        'installment.isCancelled': 'This installment is cancelled',
        'installment.belowPaid': 'Total cannot be less than the amount already paid ({paid})',
        'installment.updated': 'Installment updated successfully',

        // ====== Maintenance
        'maintenance.notFound': 'Ticket not found',
        'maintenance.propertyRequired': 'Please select a property',
        'maintenance.titleRequired': 'Please describe the problem',
        'maintenance.unitPropertyMismatch': 'That unit does not belong to the selected property',
        'maintenance.invalidTransition': 'A ticket cannot go from "{from}" to "{to}"',
        'maintenance.costRequired': 'Enter the cost before marking it resolved',
        'maintenance.created': 'Ticket created successfully',
        'maintenance.updated': 'Ticket updated successfully',

        // ====== Scheduled jobs
        'job.monthlyRentBilling': 'Monthly rent billing',
        'job.expireLeases': 'Expire finished leases',
        'job.flagExpiringLeases': 'Flag leases expiring soon',
        'job.flagOverdueRent': 'Flag overdue rent',
        'job.flagDueInstallments': 'Flag overdue installments',
        'job.markCompletedBookings': 'Mark fully paid bookings complete',

        // ====== Account / Chart of Accounts
        'account.notFound': 'Account not found',
        'account.nameRequired': 'Account name is required',
        'account.typeRequired': 'Account type is required',
        'account.parentNotFound': 'Parent account not found',
        'account.parentNotGroup': 'The parent must be a group account',
        'account.typeMismatch': 'This account must be of type "{type}" to sit under that parent',
        'account.duplicateCode': 'An account with this code already exists',
        'account.isGroup': 'A group account cannot hold transactions',
        'account.fieldLocked': '"{field}" cannot be changed after the account is created',
        'account.systemCannotDeactivate': 'A system account cannot be deactivated — posting depends on it',
        'account.systemCannotDelete': 'A system account cannot be deleted',
        'account.hasTransactions': 'This account has {count} transaction(s) and cannot be deleted',
        'account.hasChildren': 'Remove the child accounts first',
        'account.created': 'Account created successfully',
        'account.updated': 'Account updated successfully',
        'account.deleted': 'Account removed successfully',

        // ====== Journal
        'journal.narrationRequired': 'Please write what this entry is for',
        'journal.twoLinesRequired': 'A journal entry needs at least two lines',
        'journal.unbalanced': 'Entry is unbalanced — debit {debit} vs credit {credit}',
        'journal.created': 'Journal entry posted successfully',

        // ====== Expense
        'expense.notFound': 'Expense not found',
        'expense.titleRequired': 'Please write what the expense is for',
        'expense.accountRequired': 'Please select an expense head',
        'expense.amountRequired': 'Amount must be greater than zero',
        'expense.notAnExpenseAccount': '"{name}" is not an expense account',
        'expense.created': 'Expense recorded successfully',
        'expense.cancelled': 'Expense cancelled successfully',
        'expense.alreadyCancelled': 'This expense is already cancelled',

        // ====== AI
        'ai.questionRequired': 'Please type a question',
        'ai.answered': 'Answered',
        'ai.noToolAccess': 'Your role does not have access to any business data',
        'ai.noToolMatched': 'I could not find data for that. Try asking about rent, collection, dues, occupancy or expenses.',
        'ai.noAnswerFromData': 'I found the data but could not phrase an answer. Please try rewording the question.',
        'ai.conversationNotFound': 'Conversation not found',
        'ai.narrativeReady': 'Briefing ready',
        'ai.unavailable': 'The AI service is unavailable right now. All reports and screens still work.',
        'ai.budgetExceeded': "This month's AI limit has been used up. Reports and screens still work.",
        'ai.disabled': 'AI is turned off for this organization',

        // ====== Dashboard alerts
        'alert.vacantUnits': '{count} unit(s) are empty — ৳{amount} of monthly rent not coming in',
        'alert.rentArrears': '৳{amount} in rent is overdue from {count} tenant(s)',
        'alert.lowCollection': 'Only {rate}% of this month has been collected — ৳{outstanding} still due',
        'alert.leasesExpiring': '{count} lease(s) end within 30 days — ৳{rent} of monthly rent at risk',
        'alert.idleUnits': '{count} unit(s) have been empty for over 60 days',
        'alert.openTickets': '{count} maintenance ticket(s) are still open',

        // ====== NL entry / OCR
        'entry.textRequired': 'Please type or say something',
        'entry.imageRequired': 'Please attach an image of the document',
        'entry.notUnderstood': "I could not work out what to record. Try something like: rented flat 4-B to Karim for 25000 a month.",
        'entry.drafted': 'Draft ready — check it and approve',
        'entry.documentRead': 'Document read successfully',

        // ====== AI action queue
        'action.notFound': 'This suggestion was not found',
        'action.notPending': 'This suggestion has already been handled',
        'action.notFailed': 'Only a failed suggestion can be retried',
        'action.needsConfirmation': 'Please confirm these first: {fields}',
        'action.cannotExecute': 'A "{type}" suggestion cannot be applied automatically yet',
        'action.executionFailed': 'Could not apply it — {reason}',
        'action.updated': 'Draft updated',
        'action.executed': 'Approved and recorded',
        'action.rejected': 'Suggestion dismissed',
        'action.retryReady': 'Ready to try again',

        // ====== Advisor insights
        'insight.notFound': 'This finding was not found',
        'insight.generated': '{count} finding(s) ready',
        'insight.updated': 'Updated',
        'insight.invalidStatus': 'Unknown status',

        'insight.idleUnit': '{count} unit(s) sitting empty — ৳{lost} of rent already lost, ৳{monthly} more every month',
        'insight.rentArrears': '৳{amount} of rent is overdue from {count} tenant(s)',
        'insight.profitDecline': 'Profit fell ৳{amount} ({percent}%) — {topDriver} accounts for {topShare}% of it',
        'insight.expenseSpike': '{name} jumped to ৳{amount} against a ৳{average} average — ৳{excess} over',
        'insight.cashShortfall': 'Cash could run short in {days} days, about ৳{amount} below zero',
        'insight.vacancyRisk': '{count} lease(s) ending soon — ৳{amount} of monthly rent at risk',
        'insight.atRiskCustomer': '{count} tenant(s) look like they are drifting away, ৳{amount} outstanding',
        'insight.lostCustomer': '{count} customer(s) have gone quiet',
        'insight.belowMarketRent': '{count} unit(s) are below market — ৳{monthly}/month, ৳{yearly}/year on the table',

        'action.offerDiscount': 'Offer {percent}% off to fill it',
        'action.runCampaign': 'Advertise the empty units',
        'action.reviewRent': 'Check whether the asking rent is too high',
        'action.sendReminder': 'Send a payment reminder',
        'action.callTenant': 'Call the tenant',
        'action.issueDemandNote': 'Issue a demand note',
        'action.reviewExpenseHead': 'Go through the {name} bills',
        'action.compareMonths': 'Compare the two months side by side',
        'action.reviewBills': 'Review this month’s {name} bills',
        'action.pushCollection': 'Push collection on overdue rent',
        'action.deferExpense': 'Hold off on non-urgent spending',
        'action.offerRenewal': 'Offer a renewal now',
        'action.startAdvertising': 'Start advertising the unit',
        'action.retentionCampaign': 'Send a retention message',
        'action.winBackCampaign': 'Send a win-back offer',

        // ====== Reminders
        'reminder.notFound': 'Reminder not found',
        'reminder.generated': '{count} reminder(s) ready',
        'reminder.updated': 'Reminder updated',
        'reminder.invalidStatus': 'Unknown status',
        'reminder.rentDueSoon': "{name}'s rent for {unitNo} — ৳{amount} due in {days} day(s)",
        'reminder.rentOverdue': "{name}'s rent for {unitNo} — ৳{amount} overdue by {days} day(s)",
        'reminder.installmentDueSoon': 'Installment {no} for {name} — ৳{amount} due in {days} day(s)',
        'reminder.installmentOverdue': 'Installment {no} for {name} — ৳{amount} overdue by {days} day(s)',
        'reminder.leaseExpiring': "{name}'s lease on {unitNo} ends in {days} day(s) — ৳{rent}/month",
        'reminder.unpaidBill': '{title} — ৳{amount} still unpaid',
        'reminder.vatDeadline': 'VAT return for {month} is due in {days} day(s)',

        // ====== Jobs
        'job.scanReminders': 'Scan for reminders',
        'job.generateInsights': 'Generate advisor findings',

        // ====== Marketing
        'campaign.notFound': 'Campaign not found',
        'campaign.purposeRequired': 'What is this campaign for?',
        'campaign.invalidChannel': 'Pick Facebook, WhatsApp, SMS, email or a listing',
        'campaign.nothingToWriteAbout': 'There is nothing to write about right now',
        'campaign.generated': 'Draft ready — read it before sending',
        'campaign.updated': 'Campaign updated',
        'campaign.approveFirst': 'Approve the draft before sending',
        'campaign.alreadySent': 'This campaign has already been sent',
        'campaign.sent': 'Marked as sent',
        'campaign.smsTooLong': 'This is {count} characters — an SMS allows 160. Shorten it or send it another way.',

        // ====== Agents
        'agent.finance': 'Finance',
        'agent.leasing': 'Leasing',
        'agent.collections': 'Collections',
        'agent.crm': 'Customers',
        'agent.maintenance': 'Maintenance',
        'agent.sales': 'Sales',

        // ====== Automation
        'automation.notFound': 'Rule not found',
        'automation.textRequired': 'Write the rule in your own words',
        'automation.notUnderstood': 'I could not turn that into a rule. Try: send a reminder when rent is 7 days overdue.',
        'automation.noAction': 'The rule needs at least one action',
        'automation.eventRequired': 'Pick what should trigger the rule',
        'automation.unknownEvent': '"{event}" is not something the system can react to',
        'automation.parsed': 'Rule understood — check it before saving',
        'automation.created': 'Rule saved and switched on',
        'automation.updated': 'Rule updated',
        'automation.tested': 'Test run complete',
        'automation.conditionsNotMet': 'The conditions did not match, so nothing ran',
        'reminder.fromAutomation': '{text}',
        'notification.fromAutomation': '{rule} — {text}',

        // ====== Documents
        'document.renderFailed': 'Could not build the PDF. Please try again.',
        'document.notAvailable': 'This document is not available for the current setup',
        'document.nothingOverdue': 'Nothing is overdue for this person',
    },

    bn: {
        // ====== Common
        'common.serverError': 'সার্ভারে সমস্যা হয়েছে',
        'common.notFound': 'খুঁজে পাওয়া যায়নি',
        'common.created': 'সফলভাবে তৈরি হয়েছে',
        'common.updated': 'সফলভাবে আপডেট হয়েছে',
        'common.deleted': 'সফলভাবে মুছে ফেলা হয়েছে',
        'common.fetched': 'সফলভাবে লোড হয়েছে',
        'common.apiRunning': 'সার্ভার চালু আছে 🚀',
        'common.invalidLanguage': 'এই ভাষাটি সাপোর্ট করা হয় না',

        // ====== Auth
        'auth.fullNameRequired': 'পুরো নাম দিতে হবে',
        'auth.emailRequired': 'ইমেইল দিতে হবে',
        'auth.passwordRequired': 'পাসওয়ার্ড দিতে হবে',
        'auth.passwordTooShort': 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে',
        'auth.emailInvalid': 'সঠিক ইমেইল ঠিকানা দিন',
        'auth.emailAndPasswordRequired': 'ইমেইল এবং পাসওয়ার্ড দুটোই দিতে হবে',
        'auth.userExists': 'এই ইমেইল দিয়ে ইতিমধ্যে একটি অ্যাকাউন্ট আছে',
        'auth.registered': 'রেজিস্ট্রেশন সফল হয়েছে। ইমেইলে পাঠানো OTP দিয়ে যাচাই করুন।',
        'auth.otpRequired': 'OTP দিতে হবে',
        'auth.otpInvalid': 'OTP সঠিক নয়',
        'auth.otpExpired': 'OTP এর মেয়াদ শেষ হয়ে গেছে। নতুন করে OTP নিন।',
        'auth.otpSent': 'আপনার ইমেইলে নতুন OTP পাঠানো হয়েছে',
        'auth.verified': 'ইমেইল সফলভাবে যাচাই হয়েছে',
        'auth.alreadyVerified': 'এই অ্যাকাউন্ট আগেই যাচাই করা হয়েছে',
        'auth.invalidCredentials': 'ইমেইল অথবা পাসওয়ার্ড ভুল',
        'auth.notVerified': 'আগে আপনার ইমেইল যাচাই করুন',
        'auth.loginSuccess': 'সফলভাবে লগইন হয়েছে',
        'auth.logoutSuccess': 'সফলভাবে লগআউট হয়েছে',
        'auth.profileFetched': 'প্রোফাইল লোড হয়েছে',
        'auth.languageUpdated': 'ভাষার পছন্দ আপডেট হয়েছে',
        'auth.accountDisabled': 'এই অ্যাকাউন্টটি বন্ধ করা হয়েছে। অ্যাডমিনের সাথে যোগাযোগ করুন।',

        // ====== Authorization
        'authz.unauthorized': 'অনুমতি নেই। অনুগ্রহ করে লগইন করুন।',
        'authz.userNotFound': 'ইউজার খুঁজে পাওয়া যায়নি',
        'authz.invalidToken': 'টোকেন ভুল অথবা মেয়াদ শেষ',
        'authz.forbidden': 'অনুমতি নেই। এই কাজটি করার অধিকার আপনার নেই।',
        'authz.tenantMissing': 'এই অ্যাকাউন্টের সাথে কোনো প্রতিষ্ঠান যুক্ত নেই',
        'authz.tenantInactive': 'এই প্রতিষ্ঠানটি বর্তমানে নিষ্ক্রিয়',

        // ====== Tenant
        'tenant.nameRequired': 'প্রতিষ্ঠানের নাম দিতে হবে',
        'tenant.created': 'প্রতিষ্ঠান সফলভাবে তৈরি হয়েছে',

        // ====== Party
        'party.nameRequired': 'নাম দিতে হবে',
        'party.notFound': 'এই ব্যক্তি বা প্রতিষ্ঠান খুঁজে পাওয়া যায়নি',
        'party.invalidType': 'ভুল ধরন: {type}',
        'party.phoneExists': 'এই ফোন নম্বরটি ইতিমধ্যে "{name}" এর নামে সংরক্ষিত আছে',
        'party.duplicate': 'এই তথ্য দিয়ে ইতিমধ্যে একটি রেকর্ড আছে',
        'party.created': 'সফলভাবে সংরক্ষিত হয়েছে',
        'party.updated': 'সফলভাবে আপডেট হয়েছে',
        'party.deleted': 'সফলভাবে বাদ দেওয়া হয়েছে',
        'party.hasDue': 'এই ব্যক্তির বকেয়া আছে, তাই বাদ দেওয়া যাবে না',

        // ====== Property
        'property.nameRequired': 'ভবনের নাম দিতে হবে',
        'property.notFound': 'ভবনটি খুঁজে পাওয়া যায়নি',
        'property.duplicate': 'এই কোড দিয়ে ইতিমধ্যে একটি ভবন আছে',
        'property.notAnOwner': '"{name}" কে মালিক হিসেবে চিহ্নিত করা হয়নি',
        'property.created': 'ভবন সফলভাবে যোগ হয়েছে',
        'property.updated': 'ভবন সফলভাবে আপডেট হয়েছে',
        'property.deleted': 'ভবন সফলভাবে বাদ দেওয়া হয়েছে',
        'property.hasOccupiedUnits': 'এই ভবনে {count}টি ইউনিটে ভাড়াটিয়া আছে, তাই বাদ দেওয়া যাবে না',

        // ====== Unit
        'unit.notFound': 'ইউনিটটি খুঁজে পাওয়া যায়নি',
        'unit.propertyRequired': 'ভবন নির্বাচন করুন',
        'unit.unitNoRequired': 'ইউনিট নম্বর দিতে হবে',
        'unit.duplicate': 'এই ভবনে "{unitNo}" ইউনিটটি ইতিমধ্যে আছে',
        'unit.duplicateCode': 'এই কোড দিয়ে ইতিমধ্যে একটি ইউনিট আছে',
        'unit.created': 'ইউনিট সফলভাবে যোগ হয়েছে',
        'unit.updated': 'ইউনিট সফলভাবে আপডেট হয়েছে',
        'unit.deleted': 'ইউনিট সফলভাবে বাদ দেওয়া হয়েছে',
        'unit.cannotDeleteOccupied': 'এই ইউনিটে ভাড়াটিয়া আছে, তাই বাদ দেওয়া যাবে না',
        'unit.bulkRangeRequired': 'সর্বোচ্চ তলা এবং প্রতি তলার ইউনিট সংখ্যা দিন',
        'unit.bulkRangeInvalid': 'সর্বোচ্চ তলা শুরুর তলার চেয়ে ছোট হতে পারে না',
        'unit.bulkTooManyLetters': 'অক্ষর দিয়ে নাম দিলে প্রতি তলায় সর্বোচ্চ ২৬টি ইউনিট করা যায়',
        'unit.bulkTooMany': 'একবারে সর্বোচ্চ {max}টি ইউনিট তৈরি করা যাবে',
        'unit.bulkAllExist': 'এই ইউনিটগুলো ইতিমধ্যে তৈরি করা আছে',
        'unit.bulkCreated': '{count}টি ইউনিট সফলভাবে তৈরি হয়েছে',

        // ====== Lease
        'lease.notFound': 'চুক্তিটি খুঁজে পাওয়া যায়নি',
        'lease.unitRequired': 'ইউনিট নির্বাচন করুন',
        'lease.partyRequired': 'ভাড়াটিয়া নির্বাচন করুন',
        'lease.datesRequired': 'শুরু ও শেষের তারিখ দুটোই দিতে হবে',
        'lease.endBeforeStart': 'শেষের তারিখ শুরুর তারিখের পরে হতে হবে',
        'lease.rentRequired': 'ভাড়ার পরিমাণ দিতে হবে',
        'lease.unitNotVacant': '"{unitNo}" ইউনিটটি খালি নেই',
        'lease.duplicate': 'এই কোড দিয়ে ইতিমধ্যে একটি চুক্তি আছে',
        'lease.created': 'চুক্তি সফলভাবে তৈরি হয়েছে',
        'lease.updated': 'চুক্তি সফলভাবে আপডেট হয়েছে',
        'lease.notEditable': 'বাতিল বা নবায়ন করা চুক্তি সম্পাদনা করা যাবে না',
        'lease.lockedAfterBilling': 'ভাড়া ও তারিখ পরিবর্তন করা যাবে না — {count}টি বিল ইতিমধ্যে তৈরি হয়েছে',
        'lease.notActive': 'শুধুমাত্র চলমান চুক্তি বাতিল করা যায়',
        'lease.terminated': 'চুক্তি বাতিল হয়েছে এবং ইউনিটটি এখন খালি',
        'lease.notRenewable': 'শুধুমাত্র চলমান বা মেয়াদোত্তীর্ণ চুক্তি নবায়ন করা যায়',
        'lease.renewed': 'চুক্তি সফলভাবে নবায়ন হয়েছে',

        // ====== Rent invoice
        'rent.notFound': 'বিলটি খুঁজে পাওয়া যায়নি',
        'rent.leaseRequired': 'চুক্তি নির্বাচন করুন',
        'rent.invalidMonth': 'মাস YYYY-MM ফরম্যাটে দিতে হবে',
        'rent.alreadyBilled': 'এই চুক্তির {month} মাসের বিল ইতিমধ্যে তৈরি আছে',
        'rent.outsideLeasePeriod': '{month} মাসটি এই চুক্তির মেয়াদের বাইরে',
        'rent.duplicate': 'এই বিলটি ইতিমধ্যে আছে',
        'rent.created': 'বিল সফলভাবে তৈরি হয়েছে',
        'rent.updated': 'বিল সফলভাবে আপডেট হয়েছে',
        'rent.generated': '{month} মাসের {count}টি বিল তৈরি হয়েছে',
        'rent.isCancelled': 'এই বিলটি বাতিল করা হয়েছে',
        'rent.alreadyCancelled': 'এই বিলটি আগেই বাতিল করা হয়েছে',
        'rent.hasPayment': 'আগে আদায় বাতিল করুন — এই বিলে ইতিমধ্যে টাকা জমা আছে',
        'rent.belowPaid': 'মোট টাকা জমা দেওয়া টাকার ({paid}) চেয়ে কম হতে পারে না',
        'rent.cancelled': 'বিল সফলভাবে বাতিল হয়েছে',
        'rent.overdueScanned': '{count}টি বকেয়া বিল পাওয়া গেছে',

        // ====== Payment
        'payment.notFound': 'আদায়ের তথ্য খুঁজে পাওয়া যায়নি',
        'payment.partyRequired': 'ব্যক্তি নির্বাচন করুন',
        'payment.amountRequired': 'টাকার পরিমাণ শূন্যের বেশি হতে হবে',
        'payment.unknownRefType': 'অজানা বিলের ধরন: {type}',
        'payment.billNotFound': 'বিলটি খুঁজে পাওয়া যায়নি',
        'payment.billPartyMismatch': '{code} বিলটি অন্য ব্যক্তির',
        'payment.billCancelled': '{code} বিলটি বাতিল করা হয়েছে',
        'payment.allocationInvalid': '{code} বিলে ভুল পরিমাণ বসানো হয়েছে',
        'payment.allocationTooLarge': '{code} বিলে মাত্র {due} টাকা বাকি আছে',
        'payment.allocationExceedsAmount': 'বসানো টাকা মোট আদায়ের চেয়ে বেশি',
        'payment.collected': 'আদায় সফলভাবে সংরক্ষিত হয়েছে',
        'payment.cancelled': 'আদায় সফলভাবে বাতিল হয়েছে',
        'payment.alreadyCancelled': 'এই আদায়টি আগেই বাতিল করা হয়েছে',

        // ====== Ledger
        'ledger.amountRequired': 'টাকার পরিমাণ দিতে হবে',
        'ledger.reasonRequired': 'সংশোধনের কারণ লিখতে হবে',
        'ledger.openingExists': 'এই ব্যক্তির প্রারম্ভিক জের ইতিমধ্যে দেওয়া আছে',
        'ledger.openingPosted': 'প্রারম্ভিক জের সফলভাবে দেওয়া হয়েছে',
        'ledger.adjustmentPosted': 'সংশোধন সফলভাবে দেওয়া হয়েছে',

        // ====== Billing labels (pack contract)
        'billing.rentInvoice': 'ভাড়ার বিল',
        'billing.installment': 'কিস্তি',

        // ====== Booking
        'booking.notFound': 'বুকিংটি খুঁজে পাওয়া যায়নি',
        'booking.unitRequired': 'ইউনিট নির্বাচন করুন',
        'booking.partyRequired': 'ক্রেতা নির্বাচন করুন',
        'booking.priceRequired': 'বিক্রয় মূল্য দিতে হবে',
        'booking.unitNotAvailable': '"{unitNo}" ইউনিটটি বিক্রয়ের জন্য খালি নেই',
        'booking.discountTooLarge': 'ছাড় বিক্রয় মূল্যের সমান বা বেশি হতে পারে না',
        'booking.downPaymentTooLarge': 'ডাউন পেমেন্ট প্রদেয় টাকার চেয়ে বেশি হতে পারে না',
        'booking.installmentCountRequired': 'কয়টি কিস্তি হবে তা দিন',
        'booking.tooManyInstallments': 'সর্বোচ্চ ২৪০টি কিস্তি করা যাবে',
        'booking.duplicate': 'এই কোড দিয়ে ইতিমধ্যে একটি বুকিং আছে',
        'booking.created': 'বুকিং সফলভাবে তৈরি হয়েছে',
        'booking.isCancelled': 'এই বুকিংটি বাতিল করা হয়েছে',
        'booking.alreadyCancelled': 'এই বুকিংটি আগেই বাতিল করা হয়েছে',
        'booking.alreadyHandedOver': 'এই ইউনিটটি আগেই বুঝিয়ে দেওয়া হয়েছে',
        'booking.cannotCancelHandedOver': 'বুঝিয়ে দেওয়া বুকিং বাতিল করা যাবে না',
        'booking.outstandingBeforeHandover': '{amount} টাকা এখনো বাকি — আদায় করুন অথবা নিশ্চিত করে বুঝিয়ে দিন',
        'booking.handedOver': 'সফলভাবে বুঝিয়ে দেওয়া হয়েছে',
        'booking.cancelled': 'বুকিং সফলভাবে বাতিল হয়েছে',

        // ====== Installment
        'installment.notFound': 'কিস্তিটি খুঁজে পাওয়া যায়নি',
        'installment.isCancelled': 'এই কিস্তিটি বাতিল করা হয়েছে',
        'installment.belowPaid': 'মোট টাকা জমা দেওয়া টাকার ({paid}) চেয়ে কম হতে পারে না',
        'installment.updated': 'কিস্তি সফলভাবে আপডেট হয়েছে',

        // ====== Maintenance
        'maintenance.notFound': 'টিকিটটি খুঁজে পাওয়া যায়নি',
        'maintenance.propertyRequired': 'ভবন নির্বাচন করুন',
        'maintenance.titleRequired': 'সমস্যাটি কী তা লিখুন',
        'maintenance.unitPropertyMismatch': 'ইউনিটটি নির্বাচিত ভবনের নয়',
        'maintenance.invalidTransition': 'টিকিট "{from}" থেকে সরাসরি "{to}" করা যায় না',
        'maintenance.costRequired': 'সমাধান দেখানোর আগে খরচ লিখুন',
        'maintenance.created': 'টিকিট সফলভাবে তৈরি হয়েছে',
        'maintenance.updated': 'টিকিট সফলভাবে আপডেট হয়েছে',

        // ====== Scheduled jobs
        'job.monthlyRentBilling': 'মাসিক ভাড়ার বিল',
        'job.expireLeases': 'মেয়াদোত্তীর্ণ চুক্তি চিহ্নিতকরণ',
        'job.flagExpiringLeases': 'শেষ হতে যাওয়া চুক্তির সতর্কতা',
        'job.flagOverdueRent': 'বকেয়া ভাড়া চিহ্নিতকরণ',
        'job.flagDueInstallments': 'বকেয়া কিস্তি চিহ্নিতকরণ',
        'job.markCompletedBookings': 'সম্পূর্ণ পরিশোধিত বুকিং চিহ্নিতকরণ',

        // ====== Account / Chart of Accounts
        'account.notFound': 'হিসাব খাতটি খুঁজে পাওয়া যায়নি',
        'account.nameRequired': 'হিসাব খাতের নাম দিতে হবে',
        'account.typeRequired': 'হিসাব খাতের ধরন দিতে হবে',
        'account.parentNotFound': 'মূল খাতটি খুঁজে পাওয়া যায়নি',
        'account.parentNotGroup': 'মূল খাতটি অবশ্যই গ্রুপ খাত হতে হবে',
        'account.typeMismatch': 'ওই খাতের নিচে বসাতে হলে ধরন "{type}" হতে হবে',
        'account.duplicateCode': 'এই কোড দিয়ে ইতিমধ্যে একটি খাত আছে',
        'account.isGroup': 'গ্রুপ খাতে সরাসরি লেনদেন বসানো যায় না',
        'account.fieldLocked': 'খাত তৈরির পর "{field}" পরিবর্তন করা যায় না',
        'account.systemCannotDeactivate': 'সিস্টেম খাত বন্ধ করা যাবে না — হিসাব পোস্টিং এর উপর নির্ভর করে',
        'account.systemCannotDelete': 'সিস্টেম খাত মুছে ফেলা যাবে না',
        'account.hasTransactions': 'এই খাতে {count}টি লেনদেন আছে, তাই মুছে ফেলা যাবে না',
        'account.hasChildren': 'আগে এর অধীনস্থ খাতগুলো সরান',
        'account.created': 'হিসাব খাত সফলভাবে তৈরি হয়েছে',
        'account.updated': 'হিসাব খাত সফলভাবে আপডেট হয়েছে',
        'account.deleted': 'হিসাব খাত সফলভাবে বাদ দেওয়া হয়েছে',

        // ====== Journal
        'journal.narrationRequired': 'এই এন্ট্রি কীসের জন্য তা লিখুন',
        'journal.twoLinesRequired': 'জার্নাল এন্ট্রিতে অন্তত দুটি লাইন লাগবে',
        'journal.unbalanced': 'এন্ট্রি মিলছে না — ডেবিট {debit}, ক্রেডিট {credit}',
        'journal.created': 'জার্নাল এন্ট্রি সফলভাবে পোস্ট হয়েছে',

        // ====== Expense
        'expense.notFound': 'খরচটি খুঁজে পাওয়া যায়নি',
        'expense.titleRequired': 'কীসের খরচ তা লিখুন',
        'expense.accountRequired': 'খরচের খাত নির্বাচন করুন',
        'expense.amountRequired': 'টাকার পরিমাণ শূন্যের বেশি হতে হবে',
        'expense.notAnExpenseAccount': '"{name}" কোনো খরচের খাত নয়',
        'expense.created': 'খরচ সফলভাবে সংরক্ষিত হয়েছে',
        'expense.cancelled': 'খরচ সফলভাবে বাতিল হয়েছে',
        'expense.alreadyCancelled': 'এই খরচটি আগেই বাতিল করা হয়েছে',

        // ====== AI
        'ai.questionRequired': 'আপনার প্রশ্নটি লিখুন',
        'ai.answered': 'উত্তর দেওয়া হয়েছে',
        'ai.noToolAccess': 'আপনার ভূমিকায় কোনো ব্যবসায়িক তথ্য দেখার অনুমতি নেই',
        'ai.noToolMatched': 'এই বিষয়ে তথ্য খুঁজে পাইনি। ভাড়া, আদায়, বকেয়া, খালি ইউনিট বা খরচ নিয়ে জিজ্ঞেস করে দেখুন।',
        'ai.noAnswerFromData': 'তথ্য পেয়েছি কিন্তু উত্তর সাজাতে পারিনি। প্রশ্নটি একটু অন্যভাবে লিখুন।',
        'ai.conversationNotFound': 'কথোপকথনটি খুঁজে পাওয়া যায়নি',
        'ai.narrativeReady': 'সারসংক্ষেপ প্রস্তুত',
        'ai.unavailable': 'AI সেবা এই মুহূর্তে পাওয়া যাচ্ছে না। রিপোর্ট ও অন্যান্য সব কিছু ঠিকঠাক চলছে।',
        'ai.budgetExceeded': 'এই মাসের AI সীমা শেষ হয়ে গেছে। রিপোর্ট ও অন্যান্য সব কিছু চলবে।',
        'ai.disabled': 'এই প্রতিষ্ঠানের জন্য AI বন্ধ আছে',

        // ====== Dashboard alerts
        'alert.vacantUnits': '{count}টি ইউনিট খালি — মাসে ৳{amount} ভাড়া আসছে না',
        'alert.rentArrears': '{count} জন ভাড়াটিয়ার কাছে ৳{amount} ভাড়া বকেয়া',
        'alert.lowCollection': 'এই মাসে মাত্র {rate}% আদায় হয়েছে — ৳{outstanding} এখনো বাকি',
        'alert.leasesExpiring': '৩০ দিনের মধ্যে {count}টি চুক্তি শেষ হচ্ছে — মাসে ৳{rent} ভাড়া ঝুঁকিতে',
        'alert.idleUnits': '{count}টি ইউনিট ৬০ দিনের বেশি খালি পড়ে আছে',
        'alert.openTickets': '{count}টি রক্ষণাবেক্ষণ টিকিট এখনো খোলা',

        // ====== NL entry / OCR
        'entry.textRequired': 'কিছু লিখুন অথবা বলুন',
        'entry.imageRequired': 'কাগজের ছবি সংযুক্ত করুন',
        'entry.notUnderstood': 'কী লিখতে হবে বুঝতে পারিনি। এভাবে বলে দেখুন: ৪-বি ফ্ল্যাট করিমকে ২৫০০০ টাকা মাসিক ভাড়ায় দিলাম।',
        'entry.drafted': 'খসড়া প্রস্তুত — দেখে নিয়ে অনুমোদন করুন',
        'entry.documentRead': 'কাগজটি সফলভাবে পড়া হয়েছে',

        // ====== AI action queue
        'action.notFound': 'এই প্রস্তাবটি খুঁজে পাওয়া যায়নি',
        'action.notPending': 'এই প্রস্তাবটি ইতিমধ্যে নিষ্পত্তি হয়ে গেছে',
        'action.notFailed': 'শুধুমাত্র ব্যর্থ প্রস্তাব আবার চেষ্টা করা যায়',
        'action.needsConfirmation': 'আগে এগুলো নিশ্চিত করুন: {fields}',
        'action.cannotExecute': '"{type}" ধরনের প্রস্তাব এখনো স্বয়ংক্রিয়ভাবে প্রয়োগ করা যায় না',
        'action.executionFailed': 'প্রয়োগ করা যায়নি — {reason}',
        'action.updated': 'খসড়া আপডেট হয়েছে',
        'action.executed': 'অনুমোদিত ও সংরক্ষিত হয়েছে',
        'action.rejected': 'প্রস্তাবটি বাতিল করা হয়েছে',
        'action.retryReady': 'আবার চেষ্টা করার জন্য প্রস্তুত',

        // ====== Advisor insights
        'insight.notFound': 'এই পর্যবেক্ষণটি খুঁজে পাওয়া যায়নি',
        'insight.generated': '{count}টি পর্যবেক্ষণ প্রস্তুত',
        'insight.updated': 'আপডেট হয়েছে',
        'insight.invalidStatus': 'অজানা অবস্থা',

        'insight.idleUnit': '{count}টি ইউনিট খালি পড়ে আছে — ইতিমধ্যে ৳{lost} ভাড়া হারিয়েছেন, প্রতি মাসে আরও ৳{monthly}',
        'insight.rentArrears': '{count} জন ভাড়াটিয়ার কাছে ৳{amount} ভাড়া বকেয়া',
        'insight.profitDecline': 'লাভ ৳{amount} ({percent}%) কমেছে — এর {topShare}% এর জন্য দায়ী {topDriver}',
        'insight.expenseSpike': '{name} খাতে খরচ ৳{amount} হয়েছে, গড় ৳{average} — ৳{excess} বেশি',
        'insight.cashShortfall': '{days} দিনের মধ্যে টাকার টান পড়তে পারে, প্রায় ৳{amount} ঘাটতি',
        'insight.vacancyRisk': '{count}টি চুক্তি শেষ হচ্ছে — মাসিক ৳{amount} ভাড়া ঝুঁকিতে',
        'insight.atRiskCustomer': '{count} জন ভাড়াটিয়া সরে যাচ্ছেন বলে মনে হচ্ছে, ৳{amount} বকেয়া',
        'insight.lostCustomer': '{count} জন গ্রাহক অনেক দিন ধরে নিষ্ক্রিয়',
        'insight.belowMarketRent': '{count}টি ইউনিটের ভাড়া বাজারের চেয়ে কম — মাসে ৳{monthly}, বছরে ৳{yearly} বেশি পাওয়া যেত',

        'action.offerDiscount': 'ভাড়া দিতে {percent}% ছাড় দিন',
        'action.runCampaign': 'খালি ইউনিটের বিজ্ঞাপন দিন',
        'action.reviewRent': 'ভাড়া বেশি চাওয়া হচ্ছে কিনা দেখুন',
        'action.sendReminder': 'পরিশোধের তাগাদা পাঠান',
        'action.callTenant': 'ভাড়াটিয়াকে ফোন করুন',
        'action.issueDemandNote': 'ডিমান্ড নোট দিন',
        'action.reviewExpenseHead': '{name} খাতের বিলগুলো দেখুন',
        'action.compareMonths': 'দুই মাস পাশাপাশি মিলিয়ে দেখুন',
        'action.reviewBills': 'এই মাসের {name} বিলগুলো যাচাই করুন',
        'action.pushCollection': 'বকেয়া ভাড়া আদায়ে জোর দিন',
        'action.deferExpense': 'জরুরি নয় এমন খরচ আপাতত থামান',
        'action.offerRenewal': 'এখনই নবায়নের প্রস্তাব দিন',
        'action.startAdvertising': 'ইউনিটটির বিজ্ঞাপন শুরু করুন',
        'action.retentionCampaign': 'ধরে রাখার বার্তা পাঠান',
        'action.winBackCampaign': 'ফিরিয়ে আনার অফার পাঠান',

        // ====== Reminders
        'reminder.notFound': 'রিমাইন্ডারটি খুঁজে পাওয়া যায়নি',
        'reminder.generated': '{count}টি রিমাইন্ডার প্রস্তুত',
        'reminder.updated': 'রিমাইন্ডার আপডেট হয়েছে',
        'reminder.invalidStatus': 'অজানা অবস্থা',
        'reminder.rentDueSoon': '{name} — {unitNo} এর ভাড়া ৳{amount}, {days} দিনের মধ্যে দিতে হবে',
        'reminder.rentOverdue': '{name} — {unitNo} এর ভাড়া ৳{amount}, {days} দিন ধরে বকেয়া',
        'reminder.installmentDueSoon': '{name} এর {no} নম্বর কিস্তি ৳{amount}, {days} দিনের মধ্যে',
        'reminder.installmentOverdue': '{name} এর {no} নম্বর কিস্তি ৳{amount}, {days} দিন ধরে বকেয়া',
        'reminder.leaseExpiring': '{name} এর {unitNo} এর চুক্তি {days} দিনে শেষ — মাসে ৳{rent}',
        'reminder.unpaidBill': '{title} — ৳{amount} এখনো পরিশোধ হয়নি',
        'reminder.vatDeadline': '{month} মাসের ভ্যাট রিটার্ন {days} দিনের মধ্যে জমা দিতে হবে',

        // ====== Jobs
        'job.scanReminders': 'রিমাইন্ডার স্ক্যান',
        'job.generateInsights': 'পরামর্শ তৈরি',

        // ====== Marketing
        'campaign.notFound': 'ক্যাম্পেইনটি খুঁজে পাওয়া যায়নি',
        'campaign.purposeRequired': 'এই ক্যাম্পেইন কীসের জন্য?',
        'campaign.invalidChannel': 'ফেসবুক, হোয়াটসঅ্যাপ, এসএমএস, ইমেইল বা লিস্টিং বেছে নিন',
        'campaign.nothingToWriteAbout': 'এই মুহূর্তে লেখার মতো কিছু নেই',
        'campaign.generated': 'খসড়া প্রস্তুত — পাঠানোর আগে পড়ে নিন',
        'campaign.updated': 'ক্যাম্পেইন আপডেট হয়েছে',
        'campaign.approveFirst': 'পাঠানোর আগে খসড়াটি অনুমোদন করুন',
        'campaign.alreadySent': 'এই ক্যাম্পেইনটি ইতিমধ্যে পাঠানো হয়েছে',
        'campaign.sent': 'পাঠানো হয়েছে বলে চিহ্নিত',
        'campaign.smsTooLong': 'লেখাটি {count} অক্ষরের — এসএমএসে ১৬০ পর্যন্ত যায়। ছোট করুন অথবা অন্যভাবে পাঠান।',

        // ====== Agents
        'agent.finance': 'হিসাব',
        'agent.leasing': 'ভাড়া ব্যবস্থাপনা',
        'agent.collections': 'আদায়',
        'agent.crm': 'গ্রাহক',
        'agent.maintenance': 'রক্ষণাবেক্ষণ',
        'agent.sales': 'বিক্রয়',

        // ====== Automation
        'automation.notFound': 'নিয়মটি খুঁজে পাওয়া যায়নি',
        'automation.textRequired': 'নিয়মটি নিজের ভাষায় লিখুন',
        'automation.notUnderstood': 'এটি নিয়মে রূপান্তর করতে পারিনি। এভাবে লিখে দেখুন: ভাড়া ৭ দিন বকেয়া হলে তাগাদা পাঠাও।',
        'automation.noAction': 'নিয়মে অন্তত একটি কাজ থাকতে হবে',
        'automation.eventRequired': 'কী ঘটলে নিয়মটি চলবে তা বেছে নিন',
        'automation.unknownEvent': '"{event}" — এই ঘটনায় সিস্টেম সাড়া দিতে পারে না',
        'automation.parsed': 'নিয়ম বুঝেছি — সংরক্ষণের আগে দেখে নিন',
        'automation.created': 'নিয়ম সংরক্ষিত ও চালু হয়েছে',
        'automation.updated': 'নিয়ম আপডেট হয়েছে',
        'automation.tested': 'পরীক্ষা সম্পন্ন',
        'automation.conditionsNotMet': 'শর্ত মেলেনি, তাই কিছু চলেনি',
        'reminder.fromAutomation': '{text}',
        'notification.fromAutomation': '{rule} — {text}',

        // ====== Documents
        'document.renderFailed': 'PDF তৈরি করা যায়নি। আবার চেষ্টা করুন।',
        'document.notAvailable': 'বর্তমান সেটআপে এই নথিটি পাওয়া যায় না',
        'document.nothingOverdue': 'এই ব্যক্তির কোনো বকেয়া নেই',
    },
}

// ====== 'ভাড়া {amount} টাকা' — {var} replace kore
const interpolate = (text, vars) => {
    if (!vars) return text
    return text.replace(/\{(\w+)\}/g, (match, key) =>
        vars[key] !== undefined ? vars[key] : match
    )
}

// ====== t('auth.emailRequired', 'bn') → 'ইমেইল দিতে হবে'
const t = (key, lang, vars) => {
    const locale = SUPPORTED.includes(lang) ? lang : FALLBACK
    const text = messages[locale]?.[key] || messages[FALLBACK]?.[key] || key
    return interpolate(text, vars)
}

const isSupported = (lang) => SUPPORTED.includes(lang)

// ====== Kon bhasha-y uttor dite hobe — LLM-ke onuman korte deoa hoy na.
//
// KENO: tool result gulo Bangla-y bhora thake (unit-er nameBn, party-r nameBn,
// engine-er lekha line). Sei Bangla-r moddhe boshe model English proshner
// uttor-o Bangla-y likhe fele. "reply in the user's language" bole dile-o
// prai-i hoy — probabilistic jinis, tai bharosa kora jay na. Ja JS e nishchit
// kore bola jay, ta LLM-ke jiggesh korbo na (Decision 3).
//
// Niyom:
//   Bangla horof ache            → bn   (nishchit)
//   Banglish marker shobdo ache  → bn   (heuristic, kintu bhul hole-o Bangla-i
//                                        chay emon user-er kachhe Bangla-i jabe)
//   baki sob                     → user-er nijer preference
const BANGLA_SCRIPT = /[ঀ-৿]/

// ====== Banglish-er khub-i sadharon function word. Ei gulo English bakko-e
// prai ashe na, tai false positive kom. Bhul hole-o khoti seemita: uttor ta
// Bangla-y jabe, ar ei user Bangla-i pochhondo kore.
const BANGLISH_MARKERS = [
    'koto', 'koi', 'kono', 'konta', 'kar', 'kara', 'kake', 'keno', 'kemon', 'ki',
    'ache', 'ase', 'nai', 'nei', 'hoyeche', 'hoise', 'hobe', 'holo', 'kore', 'korbo',
    'korte', 'dite', 'dilam', 'peyechi', 'lagbe', 'chai', 'diye', 'theke', 'jonno',
    'amar', 'amake', 'tomar', 'ei', 'oi', 'ar', 'aro', 'sob', 'kichu',
    'mase', 'mas', 'bochor', 'din', 'aaj', 'aj', 'kal', 'ekhon',
    'taka', 'vara', 'bhara', 'baki', 'bokeya', 'adaay', 'khoroch', 'lav', 'labh',
    'khali', 'chukti', 'kisti',
]
// ⚠️ 'flat' ar 'unit' icche kore BAAD — ei duita sadharon English ERP proshne-i
// thake ("Is unit 3-A vacant?"), oita Banglish noy. 'ache' rakha hoyeche: English
// e ota "byatha" bojhay, kintu ERP-r proshne kokhono ashbe na, ar Banglish-e
// eta sob cheye sadharon shobdo.
//
// Talika-ta choto ar nirapod rakha bhalo. Bhul kore English dhorle sob cheye kharap
// ja hobe — Banglish user English uttor pabe, ar sathe sathe bujhbe. Ulto dike
// bhul hole English user Bangla uttor paye atke jabe.

const detectReplyLanguage = (text, fallback = 'bn') => {
    const value = String(text || '')
    if (BANGLA_SCRIPT.test(value)) return 'bn'

    const words = value.toLowerCase().match(/[a-z]+/g) || []
    if (words.some((word) => BANGLISH_MARKERS.includes(word))) return 'bn'

    // ====== Suddhu Latin ar kono Banglish chinho nai. Purely English bakko
    // hole 'en'-i thik. Kintu kono shobdo-i na thakle (shudhu onko ba emoji)
    // user-er nijer preference-e fire jai.
    return words.length ? 'en' : (isSupported(fallback) ? fallback : FALLBACK)
}

module.exports = { t, isSupported, SUPPORTED, FALLBACK, detectReplyLanguage }
