const { esc, money, formatDate, wrapDocument } = require('./pdfService')

// ====== PDF template (Feature #17).
// Protita template bilingual — party-r nijer bhasha onujayi label bodlay.

const LABELS = {
    bn: {
        moneyReceipt: 'অর্থ প্রাপ্তি রসিদ',
        rentInvoice: 'ভাড়ার বিল',
        demandNote: 'বকেয়া পরিশোধের নোটিশ',
        lease: 'ভাড়ার চুক্তিপত্র',
        statement: 'হিসাব বিবরণী',
        receivedFrom: 'যার কাছ থেকে',
        billedTo: 'যাকে',
        unit: 'ইউনিট',
        property: 'ভবন',
        date: 'তারিখ',
        dueDate: 'পরিশোধের শেষ তারিখ',
        period: 'সময়কাল',
        method: 'মাধ্যম',
        reference: 'রেফারেন্স',
        description: 'বিবরণ',
        amount: 'টাকা',
        rent: 'ভাড়া',
        serviceCharge: 'সার্ভিস চার্জ',
        discount: 'ছাড়',
        subtotal: 'উপমোট',
        total: 'সর্বমোট',
        paid: 'পরিশোধিত',
        due: 'বকেয়া',
        debit: 'ডেবিট',
        credit: 'ক্রেডিট',
        balance: 'স্থিতি',
        opening: 'প্রারম্ভিক জের',
        closing: 'সমাপনী জের',
        particulars: 'বিবরণ',
        receivedBy: 'গ্রহণকারী',
        authorised: 'কর্তৃপক্ষের স্বাক্ষর',
        tenantSign: 'ভাড়াটিয়ার স্বাক্ষর',
        computerGenerated: 'এটি কম্পিউটারে তৈরি নথি, স্বাক্ষর ছাড়াই বৈধ।',
        demandBody:
            'আপনার নিম্নলিখিত ভাড়া এখনো পরিশোধ করা হয়নি। অনুগ্রহ করে দ্রুত পরিশোধ করে সহযোগিতা করুন।',
        daysOverdue: 'দিন বকেয়া',
    },
    en: {
        moneyReceipt: 'Money Receipt',
        rentInvoice: 'Rent Invoice',
        demandNote: 'Demand Notice',
        lease: 'Lease Agreement',
        statement: 'Account Statement',
        receivedFrom: 'Received from',
        billedTo: 'Billed to',
        unit: 'Unit',
        property: 'Property',
        date: 'Date',
        dueDate: 'Due date',
        period: 'Period',
        method: 'Method',
        reference: 'Reference',
        description: 'Description',
        amount: 'Amount',
        rent: 'Rent',
        serviceCharge: 'Service charge',
        discount: 'Discount',
        subtotal: 'Subtotal',
        total: 'Total',
        paid: 'Paid',
        due: 'Due',
        debit: 'Debit',
        credit: 'Credit',
        balance: 'Balance',
        opening: 'Opening balance',
        closing: 'Closing balance',
        particulars: 'Particulars',
        receivedBy: 'Received by',
        authorised: 'Authorised signature',
        tenantSign: 'Tenant signature',
        computerGenerated: 'This is a computer-generated document and is valid without a signature.',
        demandBody:
            'The rent shown below is still outstanding. Please arrange payment at your earliest convenience.',
        daysOverdue: 'days overdue',
    },
}

const header = ({ tenant, title, code, date, language }) => {
    const t = LABELS[language]
    const orgName = language === 'bn' && tenant?.nameBn ? tenant.nameBn : tenant?.name

    return `
    <div class="head">
      <div>
        <div class="org">${esc(orgName)}</div>
        <div class="org-meta">${esc(tenant?.address || '')}${tenant?.phone ? ` · ${esc(tenant.phone)}` : ''}</div>
      </div>
      <div>
        <div class="doc-title">${esc(title)}</div>
        <div class="doc-meta">${esc(code)}</div>
        <div class="doc-meta">${t.date}: ${esc(formatDate(date, language))}</div>
      </div>
    </div>`
}

const footer = (language) => `
  <div class="note">${LABELS[language].computerGenerated}</div>`

// ====== Money Receipt — taka neoar por
const moneyReceipt = ({ tenant, payment, party, language = 'bn' }) => {
    const t = LABELS[language]
    const partyName = language === 'bn' && party?.nameBn ? party.nameBn : party?.name

    const rows = (payment.allocations || [])
        .map(
            (item) => `
      <tr>
        <td>${esc(item.refNo || item.refType)}</td>
        <td class="num">${money(item.amount)}</td>
      </tr>`
        )
        .join('')

    return wrapDocument({
        title: t.moneyReceipt,
        language,
        body: `
      ${header({ tenant, title: t.moneyReceipt, code: payment.code, date: payment.date, language })}

      <div class="cols">
        <div class="col">
          <div class="label">${t.receivedFrom}</div>
          <div class="value">${esc(partyName)}</div>
          <div class="org-meta">${esc(party?.phone || '')}</div>
        </div>
        <div class="col">
          <div class="label">${t.method}</div>
          <div class="value">${esc(payment.method)}</div>
          ${payment.reference ? `<div class="org-meta">${t.reference}: ${esc(payment.reference)}</div>` : ''}
        </div>
      </div>

      ${
          rows
              ? `<table>
                   <thead><tr><th>${t.description}</th><th class="num">${t.amount}</th></tr></thead>
                   <tbody>${rows}</tbody>
                 </table>`
              : ''
      }

      <div class="totals">
        <div class="row grand"><span>${t.total}</span><span>${money(payment.amount)}</span></div>
      </div>

      <div class="signs">
        <div class="sign">${t.receivedBy}</div>
        <div class="sign">${t.authorised}</div>
      </div>

      ${footer(language)}`,
    })
}

// ====== Rent Invoice
const rentInvoice = ({ tenant, invoice, party, unit, property, language = 'bn' }) => {
    const t = LABELS[language]
    const partyName = language === 'bn' && party?.nameBn ? party.nameBn : party?.name

    const lines = [
        { label: t.rent, amount: invoice.rent },
        ...(invoice.serviceCharge ? [{ label: t.serviceCharge, amount: invoice.serviceCharge }] : []),
        ...(invoice.utilities || []).map((item) => ({
            label: language === 'bn' && item.nameBn ? item.nameBn : item.name,
            amount: item.amount,
        })),
        ...(invoice.otherCharges || []).map((item) => ({
            label: language === 'bn' && item.nameBn ? item.nameBn : item.name,
            amount: item.amount,
        })),
    ]

    return wrapDocument({
        title: t.rentInvoice,
        language,
        body: `
      ${header({ tenant, title: t.rentInvoice, code: invoice.code, date: invoice.periodFrom, language })}

      <div class="cols">
        <div class="col">
          <div class="label">${t.billedTo}</div>
          <div class="value">${esc(partyName)}</div>
          <div class="org-meta">${esc(party?.phone || '')}</div>
        </div>
        <div class="col">
          <div class="label">${t.unit}</div>
          <div class="value">${esc(unit?.unitNo || '')}</div>
          <div class="org-meta">${esc(property?.name || '')}</div>
        </div>
        <div class="col">
          <div class="label">${t.period}</div>
          <div class="value">${esc(invoice.month)}</div>
          <div class="org-meta">${t.dueDate}: ${esc(formatDate(invoice.dueDate, language))}</div>
        </div>
      </div>

      <table>
        <thead><tr><th>${t.description}</th><th class="num">${t.amount}</th></tr></thead>
        <tbody>
          ${lines.map((line) => `<tr><td>${esc(line.label)}</td><td class="num">${money(line.amount)}</td></tr>`).join('')}
        </tbody>
      </table>

      <div class="totals">
        ${invoice.discount ? `<div class="row"><span>${t.discount}</span><span>− ${money(invoice.discount)}</span></div>` : ''}
        <div class="row grand"><span>${t.total}</span><span>${money(invoice.totalAmount)}</span></div>
        ${invoice.paidAmount ? `<div class="row"><span>${t.paid}</span><span>${money(invoice.paidAmount)}</span></div>` : ''}
        ${invoice.dueAmount ? `<div class="row"><span>${t.due}</span><span>${money(invoice.dueAmount)}</span></div>` : ''}
      </div>

      ${footer(language)}`,
    })
}

// ====== Demand Note — bokeya-r notice
const demandNote = ({ tenant, party, invoices, totalDue, daysOverdue, language = 'bn' }) => {
    const t = LABELS[language]
    const partyName = language === 'bn' && party?.nameBn ? party.nameBn : party?.name

    return wrapDocument({
        title: t.demandNote,
        language,
        body: `
      ${header({ tenant, title: t.demandNote, code: '', date: new Date(), language })}

      <div class="cols">
        <div class="col">
          <div class="label">${t.billedTo}</div>
          <div class="value">${esc(partyName)}</div>
          <div class="org-meta">${esc(party?.phone || '')}</div>
        </div>
        <div class="col">
          <div class="label">${t.due}</div>
          <div class="value">${money(totalDue)}</div>
          <div class="org-meta">${daysOverdue} ${t.daysOverdue}</div>
        </div>
      </div>

      <p style="margin:14px 0;">${t.demandBody}</p>

      <table>
        <thead>
          <tr><th>${t.period}</th><th>${t.dueDate}</th><th class="num">${t.due}</th></tr>
        </thead>
        <tbody>
          ${(invoices || [])
              .map(
                  (invoice) => `
            <tr>
              <td>${esc(invoice.month)}</td>
              <td>${esc(formatDate(invoice.dueDate, language))}</td>
              <td class="num">${money(invoice.dueAmount)}</td>
            </tr>`
              )
              .join('')}
        </tbody>
      </table>

      <div class="totals">
        <div class="row grand"><span>${t.total}</span><span>${money(totalDue)}</span></div>
      </div>

      <div class="signs">
        <div class="sign">${t.authorised}</div>
      </div>

      ${footer(language)}`,
    })
}

// ====== Party statement — ledger, running balance soho
const statement = ({ tenant, party, statement: data, from, to, language = 'bn' }) => {
    const t = LABELS[language]
    const partyName = language === 'bn' && party?.nameBn ? party.nameBn : party?.name

    return wrapDocument({
        title: t.statement,
        language,
        body: `
      ${header({ tenant, title: t.statement, code: party?.code || '', date: new Date(), language })}

      <div class="cols">
        <div class="col">
          <div class="label">${t.billedTo}</div>
          <div class="value">${esc(partyName)}</div>
          <div class="org-meta">${esc(party?.phone || '')}</div>
        </div>
        <div class="col">
          <div class="label">${t.period}</div>
          <div class="value">${esc(formatDate(from, language) || '—')} — ${esc(formatDate(to, language) || formatDate(new Date(), language))}</div>
        </div>
        <div class="col">
          <div class="label">${t.closing}</div>
          <div class="value">${money(data.closing)}</div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>${t.date}</th><th>${t.particulars}</th>
            <th class="num">${t.debit}</th><th class="num">${t.credit}</th><th class="num">${t.balance}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td colspan="4"><strong>${t.opening}</strong></td>
            <td class="num"><strong>${money(data.opening)}</strong></td>
          </tr>
          ${(data.entries || [])
              .map(
                  (entry) => `
            <tr>
              <td>${esc(formatDate(entry.date, language))}</td>
              <td>${esc(language === 'bn' && entry.particularsBn ? entry.particularsBn : entry.particulars)}</td>
              <td class="num">${entry.debit ? money(entry.debit) : ''}</td>
              <td class="num">${entry.credit ? money(entry.credit) : ''}</td>
              <td class="num">${money(entry.runningBalance)}</td>
            </tr>`
              )
              .join('')}
        </tbody>
      </table>

      <div class="totals">
        <div class="row"><span>${t.debit}</span><span>${money(data.totalDebit)}</span></div>
        <div class="row"><span>${t.credit}</span><span>${money(data.totalCredit)}</span></div>
        <div class="row grand"><span>${t.closing}</span><span>${money(data.closing)}</span></div>
      </div>

      ${footer(language)}`,
    })
}

module.exports = { moneyReceipt, rentInvoice, demandNote, statement, LABELS }
