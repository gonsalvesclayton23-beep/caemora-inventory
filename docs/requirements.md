# Caemora Inventory: Requirements

Nov 21, 2026 · @Clayton

## How to use this document

This is the single list of what the Caemora inventory app must do. Every requirement has an ID, a status and acceptance criteria (AC) that prove it works. Each AC becomes an automated test before it is built.

### Adding a requirement

1. Pick the area it belongs to (Products, Purchases, Shipments…) and take the next ID, e.g. PUR-07.
2. Write it in the template below, with 2 to 5 ACs, using real product names, quantities and ₹/£ amounts.
3. Add a row to the index table in Requirements with status Proposed.
4. Questions go in a comment on the requirement, or in Open questions at the end.

### Status meanings

| Status | Meaning |
| --- | --- |
| Proposed | Written, not yet agreed |
| Agreed | Clayton has approved it for building |
| Built | In the app and its ACs pass |
| Changed | Agreed or built, then edited; needs re-testing |
| Dropped | Decided against (keep it, with the reason) |

### Template

```
PUR-00  <short title>
As a   <India data entry / UK admin / viewer>
I want <what>
So that <why>

AC1  Given <what is true before>
     When  <what someone does>
     Then  <what the app must do>
AC2  …
```

Rules: one requirement per need, one check per AC, write what should happen even if the app differs today. Any language is fine.

## Product overview

The app replaces the MIT-2026 Excel tracker: it records stock bought in India and China, tracks it to Amazon or the UK, works out landed cost per unit, and reconciles what each company owes each supplier.

### Companies

Each company has its own bank account and pays for the stock sent to it.

| Code | Company | Sells on |
| --- | --- | --- |
| CMR | Caemora Ltd | Amazon FBA/FBM, eBay, OnBuy, Shopify |
| ARC | ARC | Amazon FBA |
| GOE | Goenche Ltd | Amazon FBA |
| YD | YouDent | eBay (YD-eBay), FBM |
| ALS | Al Store | Amazon FBA |
| GEN | Gentech | Sole-trader eBay store |
| GOA | Goa Sales | Limited sales |

### Suppliers

- **Peace Enterprises**: India buying partner, priced in ₹, paid by Wise from each company's account.
- **Folkbella**: India supplier paid directly in ₹ (Selsun, Regaine, Betadine, Persol).
- **Alibaba sellers**: China, priced and paid in £ (Amex, Apple Pay).
- **UK packaging suppliers**: stationery and boxes, in £.

### Users and roles

| Role | Who | Can |
| --- | --- | --- |
| Admin | Clayton (UK) | Everything: payments, rate card, settle months, users |
| Data entry | India team | Enter and edit purchases, shipments and products in open months; record receipts any time; cannot see payments |
| Viewer | e.g. accountant | Read everything including money; change nothing |

Live at caemora-inventory.vercel.app (Vercel + Supabase, London). Data imported from MIT-2026.xlsx, Jan–Nov 2026: 1,245 purchase lines, totals checked against the sheet.

## Requirements

43 requirements across 9 areas: 23 are built, 2 are changed and need re-testing (PRD-03, ACC-01), 1 is dropped (PRD-06), 6 are agreed for batch 1 and 11 are proposed (added 21–25 Nov 2026: PRD-07, PUR-06, SHP-06, SHP-07, LC-04, LC-05, REC-05, REC-06, REC-07, ACC-03, ACC-04, UI-01, UI-02, UI-03, UI-04). Details and ACs follow the index.

| ID | Requirement | Who | Status |
| --- | --- | --- | --- |
| PRD-01 | Find a product by name, FNSKU or ASIN | Data entry | Built |
| PRD-02 | One product sold by several companies | All | Built |
| PRD-03 | Add a new product while entering a purchase | Admin | Changed |
| PRD-04 | Warn when a new product looks like an existing one | Data entry | Agreed |
| PRD-05 | Agreed courier rate per product | Admin | Built |
| PRD-06 | Scan the FNSKU barcode to pick a product | Data entry | Dropped |
| PRD-07 | Product list: create products first, no duplicate names, optional ASIN | Admin | Agreed |
| PUR-01 | Enter one invoice with several products, in ₹ or £ | Data entry | Built |
| PUR-02 | Pre-fill last price and agreed courier | Data entry | Built |
| PUR-03 | Warn about likely mistakes before saving | Data entry | Built |
| PUR-04 | Edit or delete a line; settled months locked | Data entry, Admin | Built |
| PUR-05 | Filter purchases and export to CSV | All | Built |
| PUR-06 | Group several products into one shipment box | Data entry | Proposed |
| PUR-08 | Purchases by shipment: each product in a box shows goods (price × units), courier (courier × units) and the total; each box shows Paid / Part paid / Unpaid (admins, viewers) | All (pay status: Admin, Viewer) | Built |
| PUR-09 | New purchase is a box: box no. filled in (next number), date sent required (today to start with), Amazon ID / tracking / courier under More details; saving opens the box with Total, Paid, Left to pay and Pay this box | Data entry, Admin | Built |
| PUR-10 | Fresh start: every purchase, box, payment, credit note and courier bill (and the to-dos raised from them) deleted once, with backup copies, so they can be entered again keyed by CAE ID | Super admin (SQL editor) | Built |
| PUR-11 | Each box on Purchases names the supplier(s) its products were bought from | All | Built |
| PUR-12 | Purchases shows each product's FNSKU, ASIN and SKU (missing ones highlighted) and its supplier; the supplier can be changed after saving, for a whole box at once | All (change: Admin, Data entry) | Built |
| PUR-13 | A new box's Destination is FBA (Amazon warehouse: Amazon shipment ID required) or FBM (Home – Collingtree, Northampton) | Admin, Data entry | Built |
| PUR-14 | Date sent and box weight are optional when a box is made | Admin, Data entry | Built |
| PUR-15 | Tracking no. is optional, but a box on its way without one is flagged as a to-do | Admin, Data entry | Built |
| PUR-16 | New purchase only uses products already in the Products catalogue; price and courier per unit come from the catalogue (since 19 Dec 2026 filled in and typed over with a reason, PUR-22) | Admin, Data entry | Built |
| PUR-17 | New purchase: "+ Add another product to this box"; each product shows its FNSKU, ASIN and SKU, missing ones highlighted | Admin, Data entry | Built |
| PUR-18 | Saving a purchase stays on Purchases, with the newest purchase on top | Admin, Data entry | Built |
| PUR-19 | A purchase's price and courier per unit are locked to the catalogue: refused by the database if changed on a saved line (on New purchase they are typed since 19 Dec 2026, PUR-22) | Admin, Data entry | Built |
| PUR-21 | New purchase finds and buys a product's variants too, each at its own catalogue cost (replaces PRD-25) | Admin, Data entry | Built |
| PUR-22 | New purchase: price and courier per unit filled in from the catalogue and can be typed over; a figure that isn't the catalogue's needs a reason and is flagged "Not as agreed in the catalogue" | Admin, Data entry | Built |
| PUR-23 | New purchase: a product just added goes to the top of the list | Admin, Data entry | Built |
| PUR-24 | New purchase: Save purchase lists every problem together, not one at a time; once saved it lands on Purchases | Admin, Data entry | Built |
| PUR-25 | A saved purchase's quantity is easy to correct: an Edit button on every line, and raising "Sent" on its box raises the purchase | Admin, Data entry | Built |
| PUR-20 | Purchases: for the month chosen, a strip at the top with the total bought in ₹, in £, what is paid and what is left to pay; it changes with the month (and the company and supplier filters) | Admin, Viewer | Built |
| SHP-01 | Record a shipment or box with its IDs | Data entry | Built |
| SHP-02 | Record what was received, short or defective | Data entry | Built |
| SHP-03 | Allow receipts after a month is settled | Data entry | Built |
| SHP-04 | Flag shipments in transit too long | All | Built |
| SHP-05 | Track Amazon claims and reimbursements | Data entry, Admin | Proposed |
| SHP-06 | FBA box status and units received from Amazon Seller Central (each company's own account; Caemora first, ARC and Goenche later): status shown on the box and Shipments, receipt filled in when Amazon closes the shipment, units checked against Amazon, Manual when not connected | All | Built |
| SHP-07 | Courier tracking link (DPD, Parcelforce, Royal Mail) | All | Proposed |
| LC-01 | Landed cost per unit in ₹ and £ | All | Built |
| LC-02 | Landed cost per unit actually received | All | Built |
| LC-03 | Monthly ₹/£ rate from Wise payments | Admin | Built |
| LC-04 | See what went up since last month: price, courier and landed cost | Admin | Proposed |
| LC-05 | Question a supplier about an increase | Admin | Proposed |
| LC-06 | The Landed cost tab is removed (no longer needed); landed cost is still worked out where it is used (Product margins, Refunds & losses) | All | Built |
| REC-01 | Balance owed per company, supplier and month | Admin, Viewer | Built |
| REC-02 | Record payments and the account that paid | Admin | Built |
| REC-03 | Credit notes, for one or all companies | Admin | Built |
| REC-04 | Settle and reopen a month | Admin | Built |
| REC-05 | Attach invoices and payment receipts | Admin, Data entry | Proposed |
| REC-06 | Opening and closing payments, linked to the month's invoices | Admin | Proposed |
| REC-07 | Track money owed back to personal accounts (Clayton, Alroy) | Admin | Proposed |
| REC-08 | Reconciliation filtered by company (or all): that company's balance, payments, credit notes and the boxes sent that month with their goods, courier, total and pay status | Admin, Viewer | Built |
| REC-09 | Each payment on Reconciliation shows the balance due before it and after it | Admin, Viewer | Replaced by REC-11 |
| REC-10 | Simpler Reconciliation: the balance due first; every company that owes anything (the total adds up); ₹ and £ apart; what was bought this month by box; money not linked to a box called out | Admin, Viewer | Replaced by REC-11 |
| REC-11 | Reconciliation from the month's boxes: left to pay per box and in total (₹ and £ in their own columns, the summary is the table's total); a payment added there is taken off the month's boxes oldest first; money not matched to a box shown and can be matched | Admin, Viewer | Built |
| REC-12 | Reconciliation only shows: payments are made on Pay supplier (a Pay boxes button); no payment form on Reconciliation | Admin, Viewer | Built |
| REC-13 | Reconciliation: the month's total purchases (₹ and £), paid and left to pay, across all suppliers, at the top | Admin, Viewer | Built |
| REC-14 | Reconciliation: a chart of purchases in ₹ and £, month by month, for the last 1, 3, 6 or 12 months (paid part shown solid) | Admin, Viewer | Built |
| REC-15 | Reconciliation: Paid from each company for the month, in £ and ₹, as cards with a bar, the largest first | Admin, Viewer | Built |
| PAY-01 | Payments linked to supplier invoices: paid / part paid / unpaid per invoice (Pay supplier, Purchases) | Admin, Viewer | Built |
| PAY-02 | Pay supplier: opening payment (shipments being sent) and closing payment (month-end balance) for Peace; per invoice for others; linked oldest first | Admin | Replaced by PAY-07 |
| PAY-03 | Before paying: price/courier up (red) or down (green) vs the last purchase, edits after entry, courier per kg, courier invoice, short/defective; informs only; kept with the payment | Admin | Built |
| PAY-04 | Invoice cost in £ at the entry rate vs today's; Wise rate vs ECB on payments | Admin | Built |
| PAY-05 | Pay by box: Pay supplier lists each box (several products each: goods, courier, total) and products not boxed yet; tick one or several and pay; linked oldest first; box status on Purchases and the box; Reconciliation shows what each payment paid for | Admin | Built |
| PAY-06 | "Paid with" chosen from a list of payment methods (Wise, international bank transfer, credit/debit card, Trustly, bank transfer, other); admins add new ones | Admin | Built |
| PAY-07 | One way to pay: Pay supplier lists every unpaid box for the supplier and company (no payment type or month to choose); "Pay this box" arrives with the box ticked; the payment is filed in the month it was paid | Admin | Built |
| PAY-08 | Part payments are clear: the amount paid shows in green and the amount left to pay in red on the box, Purchases, Pay supplier and Reconciliation | Admin, Viewer | Built |
| PAY-09 | Payments and amounts on Purchases, boxes, Pay supplier and Reconciliation keep their paise/pence (never rounded off); amounts can be typed with commas | All | Built |
| PAY-10 | Change a payment: its amount, £, date, method, reference and notes, and which boxes it paid (e.g. one transfer for several boxes) | Admin | Built |
| PAY-11 | A paid box shows how it was paid: method, transaction number, date, £, and the whole payment if it paid other boxes too | Admin, Viewer | Built |
| PAY-12 | One payment that paid several boxes is shown as one on Reconciliation: the payment on top, lines down to each box with what it paid, and the sum underneath; a box's page lists every box of that payment | Admin, Viewer | Built |
| PAY-13 | A rupee payment whose ₹ per £1 is more than 10% away from that day's ECB rate is refused (a typing mistake in the ₹ or the £); Pay supplier shows the ₹ per £1 as it is typed | Admin | Built |
| FLG-01 | Automatic flags on purchases, shipments, payments | All | Built |
| FLG-02 | Flags inbox; acknowledge, resolve, clear old ones | Admin | Built |
| ACC-01 | Logins, roles and activation | Super admin (ROLE-01) | Changed |
| ROLE-01 | Super admin above admin: the only one who activates logins, changes roles and overrides the monthly ₹/£ rate; exactly one (Clayton) | Super admin | Built |
| SAL-01 | Sales tab for everyone; sales entered by the super admin only, for all seven companies | All (enter: Super admin) | Built |
| SAL-02 | Caemora Group sales: all seven companies together, on top of the tab and the dashboard | All | Built |
| SAL-03 | Sales period switch, comparisons (period before, same months last year), line chart, yearly totals | All | Built |
| SAL-04 | VAT tab under Sales: each VAT-registered company's quarters with sales including VAT, VAT due (Flat Rate: rate × sales), due date and status | Admin, Viewer | Built |
| SAL-05 | VAT key deadlines (return and payment due one month and 7 days after the quarter ends), overdue in red; an admin records a quarter as paid (date, amount, reference) | Admin, Viewer (record: Admin) | Built |
| SAL-06 | Each company's VAT quarters (Mar/Jun/Sep/Dec by default; Jan/Apr/Jul/Oct or Feb/May/Aug/Nov), set by an admin | Admin | Built |
| SAL-07 | VAT registration watch: each company's last 12 complete months against £90,000 (not registered) or £230,000 (Flat Rate), amber from 80% | Admin, Viewer | Built |
| INV-07 | Save next to each count on the count sheet, plus Save all | Admin, Data entry | Built |
| DSP-05 | Custom period (From/To) for daily dispatch; past dispatches follow the period | All | Built |
| DSP-06 | Daily dispatch orders and units entered per company; the day's total is their sum; past dispatches split by company | All (enter: not viewers) | Built |
| DSP-07 | Daily dispatch chart for all companies together or one company, with every period | All | Built |
| FLG-04 | Related cases (same shipment or invoice) shown together and resolved in one go; no status buttons | Admin, Data entry | Built |
| OPX-01 | Operating costs tab and colleagues list, admins and super admin only | Admin, Super admin | Built |
| OPX-02 | Enter salaries per colleague and other costs per category (date paid, company, £ or ₹); copy last month | Admin, Super admin | Built |
| OPX-03 | Operating cost totals, comparisons, % of sales, line chart, breakdowns, yearly totals | Admin, Super admin | Built |
| OPX-04 | Operating costs in £ and ₹; 12-month chart on Enter costs; £ / ₹ switch | Admin, Super admin | Built |
| AGD-01 | Agenda tab for everyone (Dispatch logins too): the next Caemora Group core meeting with its date, its agenda and past meetings | All | Built |
| AGD-02 | Put a topic on the next meeting's agenda: name, topic, time needed (1–120 min), notes; total time and start times | All | Built |
| AGD-03 | Change or remove your own topics (admins any) until the meeting; past agendas kept | All | Built |
| AGD-04 | The next meeting is made one month after the last if no date is set; admins change the date and start time | All (date: Admin) | Built |
| AGD-05 | Meeting notes kept for each meeting held, written by anyone signed in, with who saved them last | All | Built |
| AGD-06 | Action items for each meeting: what, who, due date (optional); marked done by the owner, whoever added it or an admin | All | Built |
| AGD-07 | Open actions from every meeting on the Agenda tab, soonest due first, overdue in red | All | Built |
| AGD-08 | Admins record a meeting already held, to keep its notes and actions | Admin | Built |
| AGD-09 | "I can't make it" for a meeting, with an optional reason; when it was marked is recorded; less than 24 hours before the start is late notice | All | Built |
| AGD-10 | The Agenda tab made simple: the next meeting's start, end, length and attendance at a glance; what will be covered as a running order with times; minutes per person; who's attending; Add a topic folded under it | All | Built |
| AGD-11 | The agenda as a paper document (can be printed): Attendance with everyone's answer (Confirmed, Can't make it or No reply yet) and when they gave it; Items with time, lead and minutes; "I'll attend" beside "I can't make it" | All | Built |
| AGD-12 | Past meetings read as minutes: who attended and who couldn't, the agenda, the notes as text (Edit notes to change), and the actions as a table (Action, Who, Due, Status) | All | Built |
| INV-08 | Product owner per product; Action column "Contact for reorder: <name>" | All (set: Admin) | Built |
| INV-09 | Inventory, the count sheet, the reorder list and a product's page show the CAE ID beside the product (in CAE ID order); search by CAE ID or parent | All | Built |
| INV-10 | Set reorder levels button on Inventory (admins) opens a page to set every product's reorder level and order quantity; the Inventory list itself only shows them | Admin | Built |
| INV-11 | Inventory lists the product counted longest ago first (never counted at the very top), so it gets recounted | All | Built |
| INV-12 | Inventory lists products at Reorder (urgent) at the very top, then never counted, then the rest oldest count first | All | Built |
| INV-13 | Inventory easy to read: tiles (units in stock, reorder now, on order, not counted, last count), one clear stock figure, last count with date, time and who, "Reorder at", plain-English key; count sheet shows stock now, last count and the difference as you type | All | Built |
| AUD-05 | Audit log shows names, not emails | Admin | Built |
| FLG-05 | Flags and Cases in one Issues tab (To do / All warnings); assign any warning as a to-do | All (assign: Admin) | Built |
| FLG-06 | Issues → To do opens on your own to-dos; Person is Mine / Unassigned / a person (no "Everyone"); Status is Open, In progress or Resolved (no "Open or in progress"), Open first | All | Built |
| RET-01 | Returns register: customer returns and Amazon removals; filters, search, Track link | All (edit: Admin, Data entry) | Built |
| RET-02 | Receive a return: date, quantity, condition split; received by the person signed in | Admin, Data entry | Built |
| RET-03 | An action for each returned item: back to inventory, refurbish, send to FBA, dispose (a loss) | Admin, Data entry | Built |
| RET-04 | Return reasons report; Frequent returns warning | All | Built |
| RET-05 | Cases for returns: chase, short removal or return, check Amazon reimbursement; outcomes create losses and reimbursements | Admin, Data entry | Built |
| PRD-10 | Products chosen from the catalogue everywhere; every product has a CAE ID; creating one (purchase, margins) shows a notice; margin lines linked to the catalogue | All | Built |
| PRD-11 | "Products catalogue" tab with a + New product button (duplicate check, next CAE ID) | Admin, Data entry | Built |
| PRD-12 | Changing an existing agreed courier rate or a margin line's product/courier cost waits for the super admin's approval | Admin (approve: Super admin) | Built |
| PRD-14 | Products catalogue loaded from Clayton's catalogue sheet (GOEN-PMS for Goenche): parent and child names, CIDs CAE-00001, Amazon listings, margin lines; everything else switched off | Super admin (SQL editor) | Built |
| PRD-15 | Search the catalogue by product, parent or CAE ID; from the first letter typed, the products already there are listed (Products catalogue, + New product, New purchase, Product margins) | All | Built |
| PRD-16 | Every product has an agreed product cost and courier per unit, with currency (₹, £, $, ¥), required when it is created anywhere; shown and edited in the Products catalogue's right-hand column; a purchase above it is flagged | All (edit: Admin; change approved by Super admin) | Built |
| PRD-17 | Other platforms' SKUs on a product (eBay, Etsy, Shopify, OnBuy, TikTok Shop, other), optional when it is created | Admin, Data entry | Built |
| PRD-18 | Parent field on a new product lists the parents already in the catalogue as you type (e.g. "b" → Bread); choosing one fills it in | Admin, Data entry | Built |
| PRD-19 | Click a product on Products catalogue to open its page and edit its name, parent, notes, listings (company, channel, FNSKU, ASIN, SKU), other SKUs and agreed cost | All (edit: Admin, Data entry; remove: Admin; cost: Admin) | Built |
| PRD-20 | Products catalogue has no Listings column (the companies' FNSKU/ASIN/SKUs and other SKUs are on each product's page) | All | Built |
| PRD-21 | Parent is a dropdown of the parents already in the catalogue (e.g. Dental, Electronics, Toys) with "+ New parent…"; a new parent is checked against the existing ones as it is typed, and one that matches is saved with the existing spelling | Admin, Data entry | Built |
| PRD-22 | Variants: a product sold as Pack of 2, 3 … keeps each pack as its own product (CAE ID, ASIN/FNSKU, margin line) linked under the single product (named variants and lettered CAE IDs since PRD-24) | Admin, Data entry | Built |
| PRD-23 | Product categories: every product has a category from a list (41 to start); only the super admin adds, renames or switches one off; the catalogue shows and filters by it | All | Built |
| PRD-24 | Parent and variants: a variant (pack size, quantity or other variation) keeps its parent's CAE ID with a letter (CAE-00001-A, -B …), never changed or reused; own name, barcode, listings, prices and stock | Admin, Data entry | Built |
| PRD-25 | A purchase is always of the parent product (the single unit), never a variant (replaced by PUR-21 on 19 Dec 2026) | Admin, Data entry | Replaced |
| PRD-26 | Products catalogue as parents with their variants folded under them (expand / collapse) | All | Built |
| PRD-27 | Variants highlighted in amber wherever they are shown | All | Built |
| PRD-28 | Lines and arrows from a parent to its variants, like a process map (catalogue and product page) | All | Built |
| PRD-29 | A product's cost and courier are locked once entered: only the super admin changes them straight away; anyone else (admin or data entry) uses Request a change with a reason, and it waits for the super admin's approval | Admin, Data entry (approve: Super admin) | Built |
| MRG-24 | Product margins: each platform cell shows the profit per unit in £ as well as the price and ROI | Admin, Viewer | Built |
| MRG-25 | New margin line: choose the product as you type; the line opens filled from the product (a product not in the catalogue goes to Check a margin, MRG-26) | Admin | Built |
| MRG-26 | Check a margin: work out a product's margin on every platform without saving it or adding it to the catalogue; an admin can then add it to the catalogue and save the line in one step | All (add: Admin) | Built |
| MRG-27 | Check a margin stands out (coloured buttons on Product margins and New line); the check always shows a Create product in catalogue button | All (create: Admin) | Built |
| MRG-28 | Fix: editing an existing margin line saves its name, ASIN and FNSKU (they were silently dropped) | Admin | Built |
| MRG-29 | Product margins also lists the catalogue products with no margin line yet (with Add margin line); a new product shows there straight away | All (add line: Admin) | Built |
| MRG-30 | Check a margin has a red Cancel button beside Create product in catalogue: leaves without saving anything | All | Built |
| MRG-31 | Check a margin shows the full breakdown open: landed cost in its parts, every fee with its %, what the % is taken of and the £ ("1% of £10.00 selling price = £0.10"), and how profit and ROI are worked out | All | Built |
| RET-06 | Amazon removal orders: products, parcels, Return/Disposal/Liquidation, two checks, claim window | All (edit: Admin, Data entry) | Built |
| RET-07 | Customer returns: refund type, date, return postage; returnless = loss; SAFE-T claim / eBay case | All (edit: Admin, Data entry) | Built |
| DSH-08 | Dashboard sales tiles: Line / Bars switch | All | Built |
| DSH-09 | Dashboard sales total uses the Sales tab's 12 complete months, so they match | All | Built |
| DSH-10 | A business-mindset quote of the day on the dashboard, the same for everyone all day | All | Built |
| DSH-11 | Dashboard ticker: logos for Goenche, ARC UK G, Amazon, eBay and OnBuy; Goasales, Gentech and Al Store added | All | Built |
| DSH-12 | The UK and India clocks on the dashboard show the UK and India flags | All | Built |
| DSH-13 | The Wise rate on the dashboard shows the Wise logo | All | Built |
| DSH-14 | "This month" on every chart's period switch: the Dashboard and Daily dispatch chart, Sales and Operating costs | All | Built |
| SUP-01 | Box weight on every new box (optional since PUR-14; the assumed weight is used when it is blank); courier per box and per kg; usual per kg; chart | Admin, Super admin (weight: Admin, Data entry) | Built |
| SUP-02 | Courier per unit by product and month: ups/downs, up and stayed up, extra paid; price alongside | Admin, Super admin | Built |
| SUP-03 | Courier invoice uploaded per box(es); bill vs charged; "No courier invoice" case from 1 Jan 2027 | Admin, Data entry (compare: Admin) | Built |
| SUP-12 | Suppliers in the app: add (admins, India team; also from New purchase), edit and switch off (admins); no near-duplicates | Admin, Data entry | Built |
| SUP-13 | Supplier catalogue tab: supplier ID and type (manufacturer, supplier, courier…), address and contacts, specialities, lead time, terms, courier used, paperwork with expiry, each supplier's page with what you buy from it, New purchase from a supplier | All (add, upload: Admin, Data entry; edit, delete a document: Admin) | Built |
| SUP-14 | Suppliers and Supplier checks in one menu item: tabs Catalogue (all) and Supplier checks (admins); old address redirects | All (checks: Admin) | Built |
| SUP-15 | Suppliers by region: a world map with India, China and the UK coloured and a count on each, and a card per region (suppliers, purchase lines, types); clicking one filters the list | All | Built |
| SHP-09 | Deleting a box needs the super admin's approval: ask with a reason, approve or reject, withdraw | All who edit (approve: Super admin) | Built |
| SHP-10 | A box name can be used once a month, across all companies; New purchase suggests the month's next number | Data entry, Admin | Built |
| SHP-11 | A box can be marked Closed (finished; still counts as received) | Data entry, Admin | Built |
| SHP-12 | Shipments opens on All boxes; every status can be chosen | All | Built |
| SHP-13 | A box shows its cost product by product: units, product cost and courier per unit and in total, line total, paid and left to pay, with totals | Admin, viewer | Built |
| SHP-14 | A box shows its supplier(s): name (linked to the supplier's page), supplier ID, type, place, contact, phone, email, lead time and payment terms | All | Built |
| SHP-15 | Live tracking: a box's UK tracking number shows the carrier (worked out from the number) and its latest status from the carrier, refreshed daily and whenever Shipments or a box is opened more than 4 hours after the last check, until delivered, with a Refresh button; "Delivered, not received yet" stands out | All (refresh: staff) | Built |
| SHP-16 | Shipments lists boxes by when their purchase was entered, newest first, with that date and time on each card | All | Built |
| SHP-17 | Add a box's missing Amazon shipment ID on the box page (capitals; FBA… only; not one already on another company's box or another box with the same box no.); once entered, only the super admin can change it; Amazon is then asked about it afresh | Add: Admin, Data entry; change: Super admin | Built |
| SUP-04 | A reason is required when courier or price is above the supplier's last line; box ₹/kg shown on the box | Admin, Data entry | Built |
| LOS-05 | Refunds & losses: one register; reason (admin list), source linked to its record, value at landed cost (£ and ₹), "Value needed"; shortage case outcomes create losses | All (edit: Admin, Data entry) | Built |
| LOS-06 | Reimbursements against a loss (£ or ₹, units); gross − reimbursed = net; units still open | All (edit: Admin, Data entry) | Built |
| LOS-07 | Refunds & losses summary per company and per reason (£ and ₹ separate), customer refunds for the month; full CSV export | All | Built |
| ACC-02 | Change my password | All | Built |
| ACC-03 | Audit trail of every change, by user | Admin, Viewer | Agreed |
| ACC-04 | Login history for each user | Admin | Agreed |
| IMP-01 | Import MIT-2026.xlsx with totals checked | Admin | Built |
| UI-01 | Keep each month separate | All | Agreed |
| UI-02 | Chart of units sent by each supplier | All | Proposed |
| UI-03 | Clear, easy-to-understand layout | All | Agreed |
| UI-04 | Daily FX rate on the dashboard | All | Proposed |
| UI-05 | The menu item for the page you are on is highlighted | All | Built |
| UI-06 | Menu order: Dashboard, Sales, Products catalogue, Shipments, then the rest as before | All | Built |
| UI-07 | Each box on Purchases stands apart: a shaded header band and coloured left edge, alternating indigo and teal; Not in a shipment yet in amber | All | Built |
| UI-08 | Company is always chosen from a dropdown of the companies by name (never typed), the same everywhere | All | Built |
| UI-09 | Saving a new purchase goes back to Purchases without showing "NEXT_REDIRECT" | Admin, Data entry | Built |
| FX-01 | "Rate has dropped" warning when today's ₹/£ rate is over 2% below a product margin's rate (Dashboard, Issues) | Admin | Built |
| FX-02 | Product margins lists the products affected: landed cost and lowest profit at their rate and at today's | All | Built |
| FX-03 | The month's Wise rate reads "£1 = ₹…" and says where it comes from; more than 10% from the ECB rate, it is called out in red with the month's payments and the one that doesn't fit; it follows the month's payments as they change | All (payments: Admin, Viewer) | Built |

## Build plan for Claude Code

There are 17 items to build (15 Proposed, 2 Changed). Build them in 4 batches, one Claude Code session per batch, and mark each batch Agreed before it starts.

| Batch | Requirements | Why this order | Set up first |
| --- | --- | --- | --- |
| 1 Foundations | PRD-07, PRD-03, PRD-04, ACC-01, ACC-03, ACC-04, UI-01, UI-03, plus a NFR-01 desktop re-check | Later batches rely on the product list, roles, the audit trail and month views | Mark the batch Agreed |
| 2 Money | REC-06, REC-07, REC-05, LC-04, LC-05 | REC-06 changes how payments are stored; LC-05 builds on LC-04 | Supabase Pro, for daily backups and file storage for REC-05 |
| 3 Chart | UI-02, UI-04 | Uses the month views from batch 1 | Nothing |
| 4 Shipments | PUR-06, SHP-07, SHP-05, SHP-06 | SHP-06 waits on Amazon access, the slowest thing to set up | Register as an Amazon Selling Partner API developer, authorise each Seller Central account, and put the keys in Vercel's settings (NFR-08) |

Move to Vercel Pro before the app is used with real business data (NFR-05).

### Handing a batch to Claude Code

1. Export this doc as Markdown and save it as `docs/requirements.md` in the app's repo.
2. Add one line to `CLAUDE.md`: "Requirements are in docs/requirements.md. Build only the IDs named in the prompt; every AC is an automated test."
3. Start the batch with the prompt below, changing the batch number and IDs.
4. When its ACs pass, set those requirements to Built here and export again.

```
Read docs/requirements.md. Build batch 1: PRD-07, PRD-03, PRD-04, ACC-01, ACC-03, ACC-04, UI-01, UI-03.

1. For each AC of these IDs, write an automated test first, named by ID and AC (e.g. "PRD-07 AC2"). Show me the list of tests before you build.
2. Then build until every new test passes, and keep all existing tests passing.
3. Follow every NFR, especially NFR-02 (access rules enforced in the database) and NFR-04 (never add ₹ and £ together).
4. Do not change behaviour for any requirement not listed. If an AC is unclear or conflicts with another, stop and ask me.
5. Finish with: tests added, files changed, database migrations, and anything you could not do.
```

## Products (PRD)

### PRD-01  Find a product by name, FNSKU or ASIN

**As** the India team **I want** to find the right product quickly when entering a purchase **so that** every unit is booked to the correct product.

- **AC1** Given "ENO fruit salt Sachet-Flavor Regular 30's" exists. When I type "eno reg". Then it is listed with last month's price and courier.
- **AC2** Given ENO Regular 30's has FNSKU X0024JP139 for ARC. When I type "X0024JP139". Then ENO Regular 30's is the only match.
- **AC3** Given ENO Regular 30's has ASIN B0DFZJVQJN. When I type "B0DFZJVQJN". Then ENO Regular 30's is listed.

### PRD-02  One product sold by several companies

**As** the India team **I want** the same product to carry each company's own FNSKU **so that** stock lands in the right Amazon account.

- **AC1** Given Colgate Slim Soft is X002PXPSXR for Goenche and X002QVJTH9 for Caemora. When I choose company Caemora and add Colgate Slim Soft. Then the line uses X002QVJTH9.
- **AC2** Given Vicks Inhaler is listed only for Goenche. When I choose ARC and search "Vicks". Then it shows "not yet listed for ARC".

### PRD-03  Add a new product while entering a purchase

**As** the UK admin **I want** to create a missing product without leaving the purchase I am entering **so that** I don't have to stop entering the invoice.

- **AC1** Given "Himalaya Neem Face Wash 150ml" does not exist and I am admin entering a purchase. When I choose "Create product" from the search. Then the New product form (PRD-07) opens, and once saved the product is added to the purchase line.
- **AC2** Given I am data entry and the product does not exist. When I search for it. Then I see "Not in product list: ask an admin" and have no option to create it.
- **AC3** Given an admin creates a product during a purchase. Then it has no agreed courier rate until one is set (PRD-05).

**Changed 21 Nov 2026:** only an admin can create products (PRD-07). Data entry can no longer add a product while entering a purchase; they see "Not in product list: ask an admin". ACs rewritten 22 Nov 2026; they need re-testing.

### PRD-04  Warn when a new product looks like an existing one  \[Agreed\]

**As** the India team **I want** a warning before I create a duplicate **so that** one product does not end up under two names.

- **AC1** Given "Colgate Zig Zag Toothbrush (Pack of 6)" exists. When I try to add "Colgate ZigZag Toothbrush Pack of 6". Then the app shows "Similar product exists" with the existing one to pick.
- **AC2** Given the FNSKU I type already belongs to a product. When I try to add a new product with it. Then the app stops me and offers the existing product.

### PRD-05  Agreed courier rate per product

**As** the UK admin **I want** to set the agreed courier rate per unit and the month it starts **so that** overcharges are caught automatically.

- **AC1** Given I set Vicks Inhaler to ₹30 per unit from Nov 2026. When a Nov line is entered at ₹35 courier per unit. Then it is flagged "Courier above rate card".
- **AC2** Given the same rate. When an Oct line had ₹35 courier. Then the Oct line is not flagged (rate starts in Nov).
- **AC3** Given I am data entry. When I try to change an agreed rate. Then the app refuses.

### PRD-06  Scan the FNSKU barcode to pick a product  \[Dropped\]

**Dropped 22 Nov 2026:** the app is now desktop-first (NFR-01), and a laptop cannot scan a box label with its camera. A USB barcode scanner that types the FNSKU into the search box would still work through PRD-01, with no extra build.

**As** the India team **I want** to scan the label on the box with my phone camera **so that** I don't type FNSKUs by hand.

- **AC1** Given I am on the New purchase screen on my phone. When I scan the label X0024JP139. Then ENO Regular 30's is added for the chosen company.
- **AC2** Given the scanned FNSKU is unknown. When I scan it. Then the app offers to add a new product with that FNSKU.

### PRD-07  Product list: create products first, no duplicate names, optional ASIN  \[Agreed\]

**As** the UK admin **I want** every product created once in the product list before it is used **so that** each entry picks the same product and no name appears twice.

- **AC1** Given I am admin and open Products > New product. When I enter "Himalaya Neem Face Wash 150ml", FNSKU X00ABC1234 for ARC and ASIN B0CXYZ1234. Then it saves and anyone searching "neem" on New purchase finds it straight away.
- **AC2** Given "ENO fruit salt Sachet-Flavor Regular 30's" exists. When I try to create "eno fruit salt sachet-flavor regular 30's " (other capitals, extra space). Then the app refuses with "This product already exists" and opens the existing one.
- **AC3** Given a product has no ASIN yet. When I leave ASIN blank. Then it saves, shows "No ASIN" on the product, and the ASIN can be added later.
- **AC4** Given I type ASIN "12345". Then the app refuses: "An ASIN is 10 letters and numbers, e.g. B0DFZJVQJN".
- **AC5** Given a product is not in the list. When I search for it on New purchase. Then data entry sees "Not in product list: ask an admin" and an admin sees a button to create it, and the line cannot be saved until the product exists.

### PRD-14  Products catalogue loaded from the catalogue sheet  \[Built\]

**As** the UK admin **I want** the products catalogue to be exactly my catalogue sheet (GOEN-PMS for Goenche, on Amazon) **so that** I can see how the app works with my real products, IDs and margins.

- **AC1** Given a product already in the app (e.g. bought in Nov 2026) whose FNSKU X002GU0HQR is on the sheet as CAE-00001 "Cello Pen" / "Cello-Gripper 0.5mm - Black -X10". When the sheet is loaded. Then that same product takes the CID CAE-00001, parent "Cello Pen" and name "Cello-Gripper 0.5mm - Black -X10", and its purchases, boxes and payments stay linked to it. Products are matched by FNSKU, then ASIN, then the same name (ignoring capitals and punctuation); not by the old app ID, which is a different number.
- **AC2** Given CAE-00005 is on two rows (ASIN B081QY84M2 / FNSKU X002PXPSXR and B010V82ZD0 / X002QLMM0F). Then it is one product with two Goenche Amazon listings, each keeping its ASIN, FNSKU and Amazon SKU.
- **AC3** Given a row's cost (₹, or £ where the sheet says GBP), courier, price, referral fee, FBA fee, promo and tax at £1 = ₹118. Then the product has a Product margins line for Amazon (Goenche) with those figures, and its profit is the sheet's to the penny. Other platforms are left blank.
- **AC4** Given products not on the sheet (including CMR and ARC products until their sheets come). Then they are switched off: hidden from the catalogue and the product pickers but kept with their purchase history, and their old ID moves aside as OLD-CAE-00123. Their margin lines are removed (a backup copy is kept). The catalogue shows exactly the sheet's 46 products.
- **AC5** Given the sheet ends at CAE-00046. When a new product is added. Then it gets CAE-00047, and every ID is written CAE-00001 from now on (old IDs keep their number: CAE0012 becomes CAE-00012).
- **AC6** Products catalogue shows a Parent column next to the product (child) name, and searching finds a parent name too. **+ New product** has an optional Parent and Amazon SKU.

This changes the ID format of PRD-10 / MRG-21 (CAE0001 → CAE-00001). The load runs once from the SQL editor (`supabase/updates/2026-12-12_catalogue_sheet.sql`); later company sheets (CMR, ARC) can be loaded the same way.

### PRD-15  Find a product as you type  \[Built\]

**As** the UK admin **I want** to search the catalogue by product, parent or CAE ID and see what is already there from the first letter **so that** I never create the same product twice.

- **AC1** Given "Bread loaf" (parent Bakery) and "Wholemeal" (parent Bread Co) are in the catalogue. When I type "b". Then both are listed straight away: names starting with it first, then parents starting with it, then the rest; typing "12" or "CAE-00012" puts CAE-00012 first. FNSKU and ASIN still find a product too.
- **AC2** On Products catalogue the matches appear under the search box as I type (choosing one shows it). On **+ New product** (and wherever a product is created) the products already in the catalogue are listed under the name as I type ("Already in the catalogue"). New purchase and Product margins search the same way.

### PRD-16  Product cost and courier per unit, required  \[Built\]

**As** the UK admin **I want** every product to carry its agreed product cost and courier per unit **so that** its landed cost is known from the start and an inflated price or courier is caught.

- **AC1** Given the GOEN-PMS sheet (CAE-00001 Cello pen: ₹80 + ₹55 courier). Then the catalogue product has product cost ₹80 and courier ₹55 per unit.
- **AC2** Given I create a product (Products catalogue, New purchase or Product margins). When I leave product cost or courier blank. Then it is refused ("Enter the product cost per unit." / "Enter the courier cost per unit (0 if there is none)."). Each has a currency: ₹ INR, £ GBP, $ USD or ¥ CNY. Courier can be 0; product cost must be above 0.
- **AC3** On Products catalogue the right-hand column is "Agreed cost / unit": product cost and courier per unit, each with its currency (no "from" month). Admins edit it; a change to an existing figure waits for the super admin (PRD-12).
- **AC4** Given CAE-00001's agreed cost is ₹80. When a purchase is entered at ₹95 a unit. Then it is flagged "Price above agreed cost" (critical, a to-do), as courier above the agreed courier already is. ₹80 is not flagged.

This replaces the "Agreed courier / unit … from month" column (the rate card).

### PRD-17  Other platforms' SKUs  \[Built\]

**As** the UK admin **I want** to record a product's eBay, Etsy, Shopify (and other) SKUs **so that** every listing can be traced to its CAE ID.

- **AC1** Given I create a product. Then besides ASIN, FNSKU and Amazon SKU (all optional) I can add SKUs for eBay, Etsy, Shopify, OnBuy, TikTok Shop or Other, one per platform. They show on the product's page (changed by PRD-20; they were in the catalogue's Listings column).

### MRG-24  Profit in £ on Product margins  \[Built\]

**As** the UK admin **I want** each platform price to show the profit I make in pounds **so that** I see the money, not only the percentage.

- **AC1** Given CAE-00001 sells at £4.50 on Amazon FBA (GOE). Then its cell shows £4.50, "£0.85 profit" (green; red with − for a loss) and "73.94% ROI", with the company.

### MRG-25  New margin line: pick the product as you type  \[Built\]

**As** the UK admin **I want** the new margin line to find the product as I type **so that** I don't retype products already in the catalogue.

- **AC1** Given "Bread loaf" is in the catalogue. When I open New line and type "b". Then Bread loaf is listed; choosing it opens the line filled with its CAE ID, name, ASIN/FNSKU and its agreed cost and courier (else its latest purchase). A product that isn't there is no longer created here: it goes to Check a margin first (changed by MRG-26).

### MRG-26  Check a margin before adding a product  \[Built\]

**As** the UK admin **I want** to check a new product's margin without creating anything **so that** the catalogue only holds products worth selling.

- **AC1** Product margins has a **Check a margin** button. On New line, typing a product that isn't in the catalogue offers "Check the margin for "XYZ" first (nothing is saved)" instead of creating it.
- **AC2** Check a margin takes the product name, cost, courier, exchange rate and a price per platform, and shows every platform's profit, ROI and best return, worked out as on a margin line. Nothing is saved, no catalogue product is needed, and leaving the page gives no "not saved" warning.
- **AC3** Given no platform reaches the ROI target (25%). Then it says "No platform reaches your 25% ROI target (best: Amazon FBA 12.35%). Nothing has been saved; …". (Changed by MRG-27: Create product in catalogue is still shown, and asks to confirm.)
- **AC4** Given a platform reaches the target. Then it says which (e.g. "Amazon FBA and eBay reach your 25% ROI target …") and an admin's **Create product in catalogue** button turns green (MRG-27; was "Add to catalogue and save this margin line"): the new-product fields (cost and courier filled from the check, parent, ASIN/FNSKU, SKUs), the usual notice with the new CAE ID, then the product is created and the margin line saved with it in one step.

### MRG-27  Check a margin stands out; Create product always shown  \[Built\]

**As** the UK admin **I want** the way to check a margin to be obvious, and a clear button to create the product once I've checked it **so that** new products are checked before they go in the catalogue.

- **AC1** On Product margins, **Check a margin** is a coloured (amber) button, not a grey outline.
- **AC2** On New line, a highlighted box says "New product, not in the catalogue yet? Check its margin first…" with an amber **Check a margin first** button; when a typed product isn't found, "Check the margin for "XYZ" first" is an amber button too.
- **AC3** On Check a margin, a **Create product in catalogue** button is always at the bottom: greyed out until a selling price is entered (and for non-admins); green once a platform reaches the ROI target; amber below it, and pressing it then asks "No platform reaches your 25% ROI target. Add it to the catalogue anyway?". It opens the new-product fields filled from the check, then creates the product and saves the margin line.

### PRD-18  Parents suggested as you type  \[Built; changed by PRD-21\]

**As** the UK admin **I want** the parents already in the catalogue offered as I type **so that** the same brand isn't spelled two ways.

- **AC1** Given parents Bread (3 products), Bakery Co and Tiger Balm exist. When I type "b" in Parent on a new product. Then Bakery Co, Bread and Tiger Balm are listed (those starting with "b" first), once each with how many products they have.
- **AC2** Choosing one fills in Parent. This is the same on + New product (Products catalogue) and when a product is created from Product margins' New line or the product picker. A new parent can still be typed.

### PRD-19  Open a product and edit it  \[Built\]

**As** the UK admin **I want** to click a product on Products catalogue and edit its details **so that** I can add or correct its ASIN, FNSKU and SKUs after it was created.

- **AC1** Each product name on Products catalogue is a link that opens the product's page (CAE ID, name, last bought, links to its stock and its margin line).
- **AC2** Staff (admins and data entry) edit the name, parent and notes. A blank name is refused; a name already used by another product is refused ("Already created: …").
- **AC3** Listings: each company's channel, FNSKU, ASIN and SKU can be changed and a new listing added. An ASIN must be 10 letters and numbers ("An ASIN is 10 letters and numbers, e.g. B0DFZJVQJN"); a listing needs an FNSKU, ASIN or SKU; an FNSKU or ASIN already on another product is refused.
- **AC4** Other platforms' SKUs (PRD-17) can be added by staff; changing or removing a saved SKU, or removing a listing, is for admins (removing asks to confirm).
- **AC5** The agreed cost and courier per unit are edited on the page too (admins; a change to an existing figure waits for the super admin, PRD-12).
- **AC6** Viewers see the page read only.

### MRG-28  Edited margin line keeps its ASIN and FNSKU (fix)  \[Built\]

**As** the UK admin **I want** a change to a margin line's name, ASIN or FNSKU to be saved **so that** what I type is kept.

- **AC1** Given an existing margin line. When I change its name, ASIN or FNSKU (or clear them) and save. Then the new values are kept, and the line stays linked to its catalogue product. (A comment in the database function had swallowed these three fields since 4 Dec 2026; costs, owner and notes were saved.)

### PRD-20  No Listings column on Products catalogue  \[Built\]

**As** the UK admin **I want** the catalogue list without the Listings column **so that** it is easier to read.

- **AC1** Products catalogue shows CAE ID, Parent, Product, Last bought and Agreed cost / unit only. Each company's listings (FNSKU, ASIN, SKU) and other platforms' SKUs are on the product's page (PRD-19). The Company filter still lists the products listed for that company.

### MRG-29  Catalogue products on Product margins  \[Built\]

**As** the UK admin **I want** Product margins to show every product in the catalogue **so that** I can see which ones have no margin worked out yet, including one I have just created.

- **AC1** Given CAE-00047 is in the catalogue with no margin line. Then Product margins lists it at the bottom under "In the catalogue, no margin line yet", in CAE ID order, with its CAE ID, name (opening the product's page) and parent, and an admin's **Add margin line** (opens New line with that product chosen). The count says how many there are. Searching finds them too; filtering by company or platform leaves them out (they have no prices).
- **AC2** Given a product is created anywhere (Products catalogue, New purchase, Check a margin). When I open Product margins. Then it is there straight away; once it has a margin line it moves up to the lines.

### MRG-30  Cancel on Check a margin  \[Built\]

**As** the UK admin **I want** a Cancel button on Check a margin **so that** I can drop a product that doesn't pay without saving anything.

- **AC1** Beside **Create product in catalogue** there is a red **Cancel** button. Pressing it goes back to Product margins; nothing is saved and no product is created.

### MRG-31  Full breakdown on Check a margin  \[Built\]

**As** the UK admin **I want** Check a margin to give every line of the breakdown with its working **so that** I make no assumptions about how a fee was worked out.

- **AC1** Every % line shows the %, what it is taken of and the £: "Referral fee 1% of £10.00 selling price = £0.10", "VAT on referral fee 20% of £0.10 referral fee = …", "Tax 20% of £10.00 selling price = £2.00" (likewise FBA surcharge and VAT on the FBA fee, Digital Services Tax, eBay, Shopify, OnBuy, Etsy fees and ads). A £ amount says "as entered".
- **AC2** The landed cost is shown in its parts: product cost (in ₹ "₹230 ÷ 115 (₹ to £) = £2.00") and courier to the UK.
- **AC3** Profit says "selling price − final cost" and ROI "profit ÷ landed cost", with the figures.
- **AC4** On Check a margin each calculator's breakdown (**Full breakdown**) is open, with the working in small type under each line. Margin lines keep their folded Receipt. The figures themselves are unchanged.

### PRD-21  Parent chosen from a list, or a new one checked for duplicates  \[Built\]

**As** the UK admin **I want** Parent to be a list of the parents (categories) already used, with a way to add a new one **so that** the same parent isn't created twice under another spelling.

- **AC1** Given parents Dental (3 products), Electronics (1) and Toys (2). Then Parent is a dropdown: — None —, Dental (3), Electronics (1), Toys (2) (A–Z, once each), and **+ New parent…**. This is the same on + New product, when a product is created from Product margins or New purchase, and on a product's page (PRD-19).
- **AC2** Given I choose + New parent… and type "dental", "Toy" or "electronic". Then it says it is already a parent (Dental / Toys / Electronics) with a **Use …** button. Given I type "Dentl" or "Elec". Then "Similar parents already there" lists Dental / Electronics to choose. Given nothing is close (e.g. "Garden"). Then it says it is a new parent.
- **AC3** A new parent that matches an existing one (ignoring capitals, spaces, punctuation and a plural "s") is saved with the existing spelling, so no duplicate parent is made.

This replaces PRD-18's type-ahead box with the list; choosing a parent still fills it in.

### PRD-22  Variants: packs of one product  \[Built\]

**As** the UK admin **I want** Product A, and Product A as Pack of 2, 3, 4, 5, 6, kept together **so that** I can see every pack of a product in one place.

- **AC1** Given "Colgate dental floss 50m" (₹155 + ₹15.50 courier). When I add a Pack of 3 on its page. Then a product "Colgate dental floss 50m - Pack of 3" is created with its own CAE ID, the same parent, and ₹465 + ₹46.50 courier to start with (changed on its page like any product). Each pack has its own listings (ASIN, FNSKU, SKU), margin line and stock, because Amazon lists each pack separately. The same pack size twice, a pack of a pack, or a pack of 1 is refused.
- **AC2** The single product's page lists its packs (Pack of 2, Pack of 3 …) with **+ Add pack**; a pack's page says "Pack of 3 of …" with a link back.
- **AC3** On Products catalogue each pack sits straight under its single product, smallest first, marked "↳ Pack of N".

*Changed 21 Dec 2026 by PRD-24 / PRD-26:* a variant is now named (Pack of 2, Blue, 500 ml …) rather than only a pack size, takes its parent's CAE ID with a letter instead of its own number, and sits under its parent in letter order, folded away until opened. A pack of 1 is allowed; two variants of the same name under one parent are refused.

### PRD-23  Product categories  \[Built\]

**As** the UK admin **I want** every product to have a category from a set list **so that** the catalogue can be grouped and filtered, and new categories added when needed.

- **AC1** The list starts with these 41, in this order: Electronics; Computers & Accessories; Mobile Phones & Accessories; Home & Kitchen; Home & Garden; Garden & Outdoor; DIY & Tools; Beauty & Cosmetics; Health & Personal Care; Dental & Oral Care; Pet Supplies; Pest Control; Baby Products; Toys & Games; Sports & Fitness; Clothing & Apparel; Shoes & Footwear; Bags & Accessories; Jewellery & Watches; Books & Stationery; Office Products; Grocery & Food; Automotive & Vehicle Accessories; Lighting & Electrical; Appliances; Musical Instruments; Industrial & Scientific; Business & Industrial Supplies; Luggage & Travel Accessories; Video Games & Consoles; Software; Cameras & Photography; Collectibles; Antiques & Art; Coins & Currency; Furniture & Furnishings; Kitchenware & Dining; Storage & Organisation; Craft & Hobbies; Safety & Security; Other / Miscellaneous.
- **AC2** Given I create a product (Products catalogue, New purchase, Product margins). Then a category is required (switched-off categories are not offered). A variant always has its parent's category, and follows it when the parent's changes. Products already in the catalogue have none until one is chosen on their page.
- **AC3** Given I am the super admin. When I open Products catalogue → **Categories**. Then I can add a category, rename one, or switch one off (it stays on the products that have it, is not offered for new ones, and can be switched back on); a name already in the list (capitals and spaces aside) is refused. Everyone else sees the list with how many products each has, read only; the database refuses their changes.
- **AC4** Products catalogue shows each parent's category and has a category filter.

### PRD-24  Parent and variants  \[Built\]

**As** the UK admin **I want** pack sizes, quantities and other variations kept as variants under one parent product, with IDs that show it **so that** the catalogue is tidy and an ID tells me which product a variant belongs to.

- **AC1** Given the parent "Pilot G2 pen" is CAE-00001. When I add variants Single unit, Pack of 10, Pack of 2 (on New product, typed in that order, or one at a time with **+ Add variant** on its page). Then they are CAE-00001-A, CAE-00001-B, CAE-00001-C: the letter is the order they were added, not the pack size; after Z come AA, AB …. Each takes its parent's category and parent (brand), and follows them.
- **AC2** The parent keeps its CAE ID. No CAE ID ever changes, and a product can't be moved to another parent or made a variant once saved.
- **AC3** A discontinued (switched off) or removed variant keeps its letter, and the letter is never given to another variant of that parent.
- **AC4** A variant needs a name (1–60 characters); the same name twice under one parent (capitals and spaces aside) is refused; a variant can't have variants of its own.
- **AC5** Each variant is its own product: its own name ("Pilot G2 pen - Pack of 10"), barcode, listings (FNSKU, ASIN, SKU), other SKUs, agreed cost and courier, margin line and stock. It starts at its parent's cost and courier × the single units in it (from "Pack of N", "N pack", "xN", "Set of N", or the number typed; otherwise × 1), changed on its page like any product. Every product also has an optional barcode.

The packs made under PRD-22 became variants of their single product, named "Pack of N" and lettered by pack size (their earlier CAE-000NN numbers are not reused). This is the one time their IDs changed.

### PRD-25  Purchases are of the parent  \[Built\]

**As** the UK admin **I want** purchases always made of the parent product **so that** the cost recorded is the cost of a single unit.

- **AC1** New purchase lists parent products only; typing a variant's FNSKU or ASIN finds its parent. Saving a purchase of a variant is refused ("buy its parent product (the single unit)"), and the database refuses it too.

*Replaced 19 Dec 2026 by PUR-21: a variant is found and bought as itself.*

### PRD-26  Catalogue grouped by parent  \[Built\]

**As** the UK admin **I want** to see the catalogue as parents with their variants under them **so that** the list is short and each product family is together.

- **AC1** Products catalogue lists parents in CAE ID order; a parent with variants has a **▸ N variants** button that opens them under it (in letter order, marked "↳ Pack of 10" etc.) and **▾** to fold them; **Show all variants / Fold all variants** does every parent at once. Variants start folded.
- **AC2** When searching or filtering (name, CAE ID, parent, category, company), a matching variant is shown under its parent and a matching parent with its variants, all opened.
- **AC3** Stock stays per variant: each variant is its own line on Inventory and the count sheet (unchanged).

### PRD-27  Variants stand out in amber  \[Built\]

**As** the UK admin **I want** every variant highlighted in amber **so that** I can tell variants from parent products at a glance.

- **AC1** A variant is recognised by its CAE ID (the parent's with a letter, CAE-00001-A); wherever a CAE ID is shown, a variant's is an amber badge and a parent's stays plain grey.
- **AC2** On Products catalogue a variant's row is amber (pale amber with an amber left edge), its name has an amber "↳ Pack of 2" badge, and the **▸ N variants** button is amber.
- **AC3** A variant's own page shows an amber "Variant: Pack of 2" beside its name and an amber Variants box; a parent's page lists its variants as amber rows.
- **AC4** The same amber CAE ID (and amber row in lists) on Inventory, the count sheet, the reorder list, the catalogue search list, "Already in the catalogue" and the product picker. On Inventory a row that needs reordering stays red.

### PRD-28  Parent linked to its variants with lines and arrows  \[Built\]

**As** the UK admin **I want** lines and arrows from a parent to its variants, like a process map **so that** I can see at a glance which variants come from which parent.

- **AC1** An amber dot at the parent with a line running down; on each variant's row the line branches across and ends in an arrow pointing at the variant; the line stops at the last variant.
- **AC2** On Products catalogue the lines show whenever a parent's variants are open (▾), under the CAE ID column.
- **AC3** On a parent's page, the Variants box shows the parent ("parent, bought as the single unit") at the top with the lines and arrows down to each variant.

### PRD-29  Cost and courier locked once entered  \[Built\]

**As** the super admin **I want** a product's cost and courier locked once they are entered **so that** nobody changes them without my approval.

- **AC1** Once a product has a cost or courier, the Products catalogue and the product's page show them with "🔒 Locked: only the super admin changes it". The super admin's **Change** saves at once.
- **AC2** Anyone else (admin, data entry) sees **Request a change**: the new figures and a reason (required). It is sent to the super admin and waits under Price changes with the reason; the figures stay as they were until approved. "A change is waiting for approval" shows on the product.
- **AC3** The database never applies a change by anyone but the super admin straight away: an admin's is held (PRD-12) and the India team's is refused without a reason: "The cost and courier are locked: use Request a change and give a reason." A product with no cost or courier yet can have them entered by an admin without approval (as before). (Builds on PRD-12.)

### INV-09  CAE ID in Inventory  \[Built\]

**As** the UK admin **I want** the CAE ID beside each product in Inventory **so that** stock counts use the same identifier as everything else.

- **AC1** Inventory, the Count sheet, the Reorder list and a product's stock page show the CAE ID beside the product name (Inventory also shows the parent), listed in CAE ID order (the Inventory list itself is now oldest count first, INV-11; CAE ID order within the same date).
- **AC2** Searching Inventory or the Count sheet finds a product by its CAE ID (e.g. CAE-00046) or parent, as well as its name.

### INV-10  Set reorder levels page  \[Built\]

**As** the UK admin **I want** a Set reorder levels button that opens its own page **so that** the Inventory list just shows stock and isn't confusing.

- **AC1** Given I am an admin on Inventory. When I press **Set reorder levels**. Then a page lists every product (searchable) with what Reorder level and Order quantity mean, and a level and quantity box with Save on each row; saving uses the same checks as the product page's Reorder settings (level a whole number 0 or more, quantity more than 0, blank for none). Non-admins don't see the button and are sent back to Inventory.
- **AC2** The Inventory list shows the reorder level read-only for everyone (no boxes).

### INV-11  Oldest count first  \[Built\]

(Since INV-12, this order applies after the Reorder products at the top.)

**As** the UK admin **I want** the product counted longest ago at the top of Inventory **so that** we know what needs recounting.

- **AC1** Given products never counted, counted 1 Nov, 20 Nov (two) and 8 Dec. When I open Inventory. Then the never-counted ones come first, then 1 Nov, then the two 20 Nov ones in CAE ID order, and 8 Dec last.
- **AC2** Searching or filtering by status keeps that order.

### INV-12  Reorder first  \[Built\]

**As** the UK admin **I want** the urgent reorders at the top of Inventory **so that** I see them before anything else.

- **AC1** Given products at Reorder (counted 20 Nov and 8 Dec), one never counted, and others OK or On order. When I open Inventory. Then the Reorder ones come first (20 Nov before 8 Dec), then the never-counted one, then the rest oldest count first (On order and OK together).
- **AC2** Searching or filtering by status keeps that order.

### INV-13  Inventory easy to read  \[Built\]

**As** the UK admin **I want** the Inventory page to stand out and be easy to understand **so that** anyone can see at a glance what stock we have, when it was last counted and by whom, and what needs reordering.

- **AC1** Tiles at the top: **Units in stock** (all products), **Reorder now** (red when any), **On order**, **Not counted**; each opens that list. A **Last count** tile shows the latest count's date, time and who, and how long ago.
- **AC2** Each product's **Last counted** shows the date and time (UK) it was saved, who counted it and how long ago: green up to a week, amber up to a month, red after or never counted.
- **AC3** **Stock now** is one large number; how it is made up shows underneath only when needed ("100 counted + 30 received since").
- **AC4** **Reorder at** reads "Reorder at 50 · order 300" (or "No reorder level"). Products to reorder have a red row and a red stock figure.
- **AC5** A plain-English key above the list says what Stock now and Reorder at mean. On phones each product is a card with the same figures.
- **AC6** The count sheet shows each product's **Stock now** and **Last counted** (date, time, who), and as you type a figure, the difference ("−5 against expected", or "as expected").

### DSH-11  New logos in the dashboard ticker  \[Built\]

**As** the UK admin **I want** the ticker to use our own logo files and show every company **so that** the dashboard looks right.

- **AC1** The companies run Caemora, YouDent (unchanged), Goenche and ARC UK G (now logos instead of names), then Goasales, Gentech and Al Store (new, with their logos).
- **AC2** The platforms run Amazon, eBay and OnBuy with the supplied logos (replacing the Amazon and OnBuy names and the old eBay mark), and Shopify, Etsy and TikTok unchanged.

### DSH-12  Flags on the clocks  \[Built\]

**As** any user **I want** the UK and India clocks to show their flags **so that** I can tell them apart at a glance.

- **AC1** The UK clock shows the UK flag (Union Jack) and the India clock the India flag (saffron, white with the Ashoka Chakra, green), beside the name.
- **AC2** The flags are drawn in the page, so they look the same on every computer (flag emoji show as "GB" and "IN" letters on Windows).

### DSH-13  Wise logo on the Wise rate  \[Built\]

**As** the UK admin **I want** the Wise logo beside the Wise rate **so that** I can tell at a glance which rate is ours from Wise.

- **AC1** On the dashboard's exchange-rate card, this month's Wise rate has the Wise logo (Wise mark and name on Wise green) beside "<month> Wise rate".

### DSH-14  "This month" on every chart  \[Built\]

**As** the UK admin **I want** a "This month" choice wherever a chart has a period switch **so that** I can see how the month is going so far.

- **AC1** The dispatch chart (Dashboard and Daily dispatch) offers **This month** first: the 1st of this month to today, a point per day, compared with the same days of last month (e.g. 1 to 12 December against 1 to 12 November; a shorter last month stops at its last day). The company choice (DSP-07) and Past dispatches follow it.
- **AC2** Sales offers **This month** first: this month's figures so far, compared with last month and with the same month last year.
- **AC3** Operating costs offers **This month**, the same as Sales.
- **AC4** The other choices stay as they were, and so do the defaults (Last 30 days for dispatch, Last 12 months for Sales and Operating costs) and the remembered choice on each device.

### NFR-10  Dashboard in under a second  \[Built\]

**As** the UK admin **I want** the dashboard to load in under a second **so that** I'm not waiting every time I open the app.

- **AC1** The login is checked without a trip to Supabase where the project's signing keys allow it (getClaims), and the profile read once.
- **AC2** The menu's to-do badge is read at the same time as the profile, not after it.
- **AC3** The top of the dashboard (title, clocks, quote of the day, ticker) is drawn at once, with an outline where the figures go; the figures stream in underneath.
- **AC4** All the dashboard's figures are read in one round, at the same time. The daily checks (run by the first page opened each day) finish after the page is sent, so they never hold it up.

### NFR-11  Faster pages from India  \[Built\]

**As** an India colleague **I want** pages to open without a wait **so that** working from India is as quick as from the UK.

The server and the database are both in London, so what costs India is each trip from India to London and back (about 0.15 s).

- **AC1** The sign-in check in front of every page (which Vercel can run near the visitor) reads the login cookie itself and lets the page through without asking Supabase while the login is good for more than a minute.
- **AC2** A login that is about to run out, has run out, is missing or can't be read is checked and refreshed by Supabase as before. The London server still checks the login for every page, and the database still checks every read and write.
- **AC3** A page opened in the last 30 seconds opens straight from the browser's memory, with no trip to London. Saving anything refreshes the pages it changes, so a save is never hidden.
- **AC4** The server stays in London, next to the database.

### DSP-06  Dispatch entered per company  \[Built\]

**As** the UK admin **I want** each company's merchant fulfilled orders and units entered every day **so that** I can see which company is dispatching what.

- **AC1** Given I open Daily dispatch. Then there is a line for each company (Caemora, ARC, Youdent, Goenche, Goasales, Gentech, Al Store) with orders and units, and an All companies total added up as I type. When I enter Caemora 20 orders / 30 units and ARC 10 / 12 and save. Then the day's total is 30 orders, 42 units (the dashboard chart uses this total). A company left blank is not entered.
- **AC2** Each company entered needs both figures, whole numbers, units never fewer than orders; at least one company must be entered. Saving the day again corrects it (a company cleared to blank is removed and the total follows). Who entered and corrected it is kept, and every change is in the Audit log.
- **AC3** Past dispatches show each day's orders by company (e.g. "Caemora 20 · ARC 10"). A day entered as one total before this change stays as it is ("one total (before per company)") until it is entered per company, which replaces it.

### DSP-07  Dispatch chart by company  \[Built\]

**As** the UK admin **I want** to choose a company for the dispatch chart **so that** I can see each company's trend.

- **AC1** On Daily dispatch a **Show** list offers All companies (default) or one company. The chart, the orders/units/units-per-order figures with the comparison, and the past dispatches follow it, for every period (This month (DSH-14), Last 30 days, Last month, Last 3, 6, 12 months, Custom).
- **AC2** The dashboard chart stays all companies together.

## Sales and VAT (SAL)

SAL-01..SAL-03 are described in How it works §6a.

### SAL-04  VAT by quarter under Sales  \[Built\]

**As** the UK admin **I want** each company's VAT by quarter worked out from the sales I enter **so that** I know what we owe HMRC without a separate spreadsheet.

- **AC1** Sales has two tabs, **Sales** and **VAT**; VAT is shown to admins and viewers (those who can see money).
- **AC2** For each company with a VAT rate (Caemora Ltd and ARC UK G Ltd, 7.5% Flat Rate): the running quarter and the four before it, each with its months, **Sales incl. VAT** (the three months typed in on Sales), "N of 3 months entered" when one is missing, **VAT due** (rate × sales including VAT, to the penny), **Due by** (one month and 7 days after the quarter ends, e.g. 7 Feb for Oct to Dec) and **Status**.

### SAL-05  VAT deadlines and VAT paid  \[Built\]

- **AC1** **Key deadlines** at the top: every quarter not recorded as paid, soonest first, each with its due date, company, quarter and VAT: **Overdue by N days** (red), **Due in N days** (amber, within 14 days), **Due in N days** (later) or **Quarter running** (the figure so far). A note says both the return and payment are due that day, and Direct Debit is taken 3 working days later.
- **AC2** An admin records a quarter as **paid**: date paid (not in the future, after the quarter ends), amount (the VAT worked out to start with) and an optional reference. Who recorded it and when are set by the database and shown; an amount different from the VAT worked out is pointed out. **Undo** removes it. Only admins record it; the India team and Dispatch logins don't see it. Every change is in the Audit log.
- **AC3** VAT paid is tracked in the app from 24 Dec 2026: a quarter due before then with nothing recorded shows **Not recorded here** (grey), not overdue, and is not a key deadline; an admin can still mark it as paid.

### SAL-06  VAT quarters per company  \[Built\]

- **AC1** Each VAT company's quarters end in Mar, Jun, Sep, Dec (the default), Jan, Apr, Jul, Oct, or Feb, May, Aug, Nov, chosen by an admin on the VAT tab; the quarters and deadlines follow it.

### SAL-07  VAT registration watch  \[Built\]

- **AC1** For each company not registered, sales over the 12 complete months ending last month against the **£90,000** registration limit; for each Flat Rate company, against the **£230,000** limit for leaving the Flat Rate. A bar per company, amber with "Getting close" from 80%, red with "Over: must register for VAT" (or talk to your accountant about leaving the Flat Rate) above the limit, and "N of 12 months entered" when months are missing.

## Agenda (AGD)

### AGD-01  Agenda tab  \[Built\]

**As** a colleague **I want** an Agenda tab **so that** I can see what the next Caemora Group core meeting will cover and when it is.

- **AC1** Everyone signed in sees **Agenda** in the menu, Dispatch logins too. It opens on the **next meeting**: "Caemora Group core meeting", its date in full (e.g. "Monday 4 January 2027", with the time when set) and how many days away it is.
- **AC2** Below are the topics on its agenda, in the order they were added, each with its number, the person, the topic, the time needed and any notes. A new meeting starts with an empty agenda. **Past meetings** (the last 12) are listed underneath, each opening to show its agenda (since AGD-05, also its notes and actions).

### AGD-02  Put a topic on the agenda  \[Built\]

**As** a colleague **I want** to put my topic on the next meeting's agenda with the time I need **so that** the meeting can be planned.

- **AC1** Add a topic: **Name** (you), **Topic**, **Time needed (min)** and **Notes** (optional). The agenda shows how many topics and the total time; when the meeting has a start time, each topic shows when it starts (one after another, in order).
- **AC2** The topic is required and the time is a whole number of minutes, 1 to 120.
- **AC3** An admin can choose whose topic it is (any active login), e.g. for a colleague who asked them to add it. Everyone else adds only their own (checked by the database).

### AGD-03  Change or remove a topic  \[Built\]

**As** a colleague **I want** to change or remove my topic **so that** the agenda stays right.

- **AC1** You change (topic, time, notes) or remove your own topics; admins can change or remove anyone's. Other people's topics have no Change or Remove.
- **AC2** Once the meeting day has passed its agenda is kept as it was; only an admin can still correct it. Every add, change and removal is in the Audit log.

### AGD-04  When the next meeting is  \[Built\]

**As** the UK admin **I want** the meeting about once a month, with a date we can change **so that** everyone knows when to be ready.

- **AC1** If no meeting is set for today or later, the next one is made one month after the last meeting (moved on a month at a time until it is today or later); the very first is the first Monday of next month. Opening the tab never makes two.
- **AC2** An admin changes the next meeting's **date** and an optional **start time** (Change date). The date can't be in the past or on the day of another meeting. Others can't change it.

### AGD-05  Meeting notes  \[Built\]

**As** the UK admin **I want** the notes of each meeting kept **so that** we can look back at what was discussed and decided.

- **AC1** Under **Past meetings: notes and actions**, each meeting held (today's too, so notes can be taken during it) has its **Meeting notes**: anyone signed in writes them and saves; "Last saved by <name>, <date and time>" shows underneath. Every save is in the Audit log.
- **AC2** The most recent meeting held opens first; older ones (the last 12) open on a click and show their agenda, notes and actions.

### AGD-06  Action items  \[Built\]

**As** the UK admin **I want** the actions agreed at each meeting recorded with who does them and by when **so that** they get done.

- **AC1** Each meeting held has **Actions**: what is to be done (required), **Who** (any active login, you by default) and **Due** (optional). Anyone signed in adds them.
- **AC2** **✓ Done** marks it done, with who and when ("Done 20 Dec 2026 by Dee"); **Open again** undoes it. Only the person it is for, whoever added it or an admin can do this; whoever added it or an admin can remove it. A due date passed shows **Overdue** in red; today, **Due today** in amber.

### AGD-07  Open actions  \[Built\]

**As** a colleague **I want** every action not done yet in one place **so that** nothing agreed is forgotten between meetings.

- **AC1** The Agenda tab lists **Open actions** from every meeting: the action, who (yours marked "(you)"), the due date and which meeting it came from; soonest due first, those with no date after (newest meeting first). Done there with **✓ Done**; when nothing is open it says so.

### AGD-08  Record an earlier meeting  \[Built\]

**As** the UK admin **I want** to record a meeting held before (e.g. the last one, before the Agenda tab existed) **so that** its notes and actions are kept too.

- **AC1** **+ Record an earlier meeting** (admins) adds a meeting on a past date; it appears under Past meetings with empty notes and actions to fill in. A date that already has a meeting is refused; a meeting's date still can't be moved into the past (AGD-04 AC2).

### AGD-09  "I can't make it"  \[Built\]

**As** the UK admin **I want** colleagues who can't come to the meeting to say so, at least 24 hours before, with a record of when they said it **so that** I can plan the meeting and see who gave notice in time.

- **AC1** On the next meeting, **I can't make it** with an optional reason marks you unavailable. When you marked it is recorded by the database (no one types it, and changing the reason later keeps the first time). Once per person per meeting.
- **AC2** The tab says "Say so by <the day before, at the start time>" (24 hours before; a meeting with no start time is taken to start at 09:00 UK time). Each person under **Can't make it** shows their reason, when they marked it and **In good time** or **Late notice: less than 24 hours before** (red), worked out from the meeting's start at the time it's shown.
- **AC3** **I can make it after all** takes it back (your own; admins anyone's), until the meeting day. Marking again later records the new time.
- **AC4** Admins can mark someone else (e.g. who phoned in): "marked … by <admin>". Topics of someone who can't make it are tagged "can't make it". After the meeting day it is kept as it was (admins can still correct it) and shows under the past meeting as **Couldn't make it**. Every change is in the Audit log.

### AGD-10  The Agenda tab made simple  \[Built\]

**As** the UK admin **I want** the agenda to be clear at a glance **so that** everyone knows what will be covered, who is attending, when the call starts and how many minutes each person has.

- **AC1** One card for the next meeting: a calendar date, its name and how far away it is, and four figures: **Starts** (UK time; 09:00 shown as assumed when no time is set), **Ends about** (after the last topic), **Length** (total minutes, number of topics) and **Attending** (e.g. 3 of 4, how many can't make it).
- **AC2** **What will be covered**: the topics as a running order, each with its start time, "1 of 4", the topic, who, notes and minutes, ending with the end time and the total. **Who's attending**: everyone except those who can't make it, beside **Can't make it** (AGD-09 unchanged).
- **AC3** **Minutes per person**: each person with a topic (and coming), their total minutes as a bar, most first.
- **AC4** **+ Add a topic** is folded under the agenda (open when nothing is on it yet). Open actions and Past meetings stay below as before.

### AGD-11  The agenda as a paper document, with clear attendance  \[Built\]

**As** the UK admin **I want** the agenda to look like a paper agenda, with who is attending and when they confirmed **so that** it is clear before the meeting.

- **AC1** Under the next-meeting card (unchanged), the agenda is a sheet of paper: AGENDA, the meeting's name, date, start to end time and length; **Attendance**; **Items** (Time, Item, Lead, Minutes, then End and the total); **Minutes per person**. **Print** prints only the sheet.
- **AC2** Attendance lists everyone: **✓ Confirmed** (with when), **Can't make it** (when, reason, In good time or Late notice) or **No reply yet**; confirmed first. "answered by <name>" when an admin answered for someone. The Attending figure is how many confirmed, of everyone.
- **AC3** **Will you be there?**: "✓ I'll attend" beside "I can't make it". Either can be taken back; answering one replaces the other. Admins can answer for someone else. When the answer was given is recorded by the database; after the meeting day only admins can change it. (Changes AGD-10 AC2: Who's attending is now the Attendance list.)

### AGD-12  Past meetings as tidy minutes  \[Built\]

**As** the UK admin **I want** past meetings to read like minutes **so that** they are easy to follow.

- **AC1** Each past meeting (newest open) shows, on the left, who attended, who couldn't make it and the agenda; on the right, the notes as text (**Edit notes** to change them) and the actions agreed as a table: **Action**, **Who**, **Due**, **Status** (Open, Due today, Overdue, Done with date and who), with the buttons and **Add action** under it.

## Purchases (PUR)

### PUR-01  Enter one invoice with several products, in ₹ or £

**As** the India team **I want** to enter a whole invoice from my laptop **so that** we stop using the Excel sheet.

- **AC1** Given I am logged in as data entry. When I enter invoice PE-131 for ARC: 50 units ENO Regular 30's at ₹260 + ₹130 courier. Then it saves and shows a total of ₹19,500.
- **AC2** Given vendor Alibaba is chosen. When I open the form. Then the currency switches to £.
- **AC3** Given I choose "New shipment" with FBA15MY6VJDX. When I save. Then the products are linked to that shipment.

### PUR-02  Pre-fill last price and agreed courier

**As** the India team **I want** the usual price and courier filled in for me **so that** entry is fast and consistent.

- **AC1** Given ENO Regular 30's was ₹260 + ₹130 courier last month, and no rate card is set. When I add it. Then price ₹260 and courier ₹130 are filled in.
- **AC2** Given an agreed courier rate of ₹125 exists. When I add the product. Then courier is filled with ₹125, not last month's ₹130.

### PUR-03  Warn about likely mistakes before saving

**As** the India team **I want** to see warnings while I type **so that** errors are fixed before they reach Clayton.

- **AC1** Given ENO Regular 30's was ₹260 last month. When I enter ₹300 (more than 5% change). Then I see "Price was ₹260 last time".
- **AC2** Given a ₹120 product. When I enter courier ₹150. Then I see "Courier is more than the product price".
- **AC3** Given currency is ₹. When I enter a price of 2.6. Then I see "₹2.6 looks like a £ price".
- **AC4** Given I am entering a purchase. When I leave the invoice number empty. Then I see "No invoice number: this will be flagged".
- **AC5** Given any warning shows. When I press Save. Then it still saves (warnings never block).

### PUR-04  Edit or delete a line; settled months locked

**As** the India team and the admin **I want** to correct mistakes, but not change money after a month is settled **so that** settled accounts stay final.

- **AC1** Given November is open. When I change a quantity. Then it saves and the line total updates.
- **AC2** Given October is settled and I am data entry. When I change a price in October. Then the app refuses: "October 2026 is settled. Ask an admin."
- **AC3** Given October is settled and I am admin. When I change a price with reason "Corrected invoice". Then it saves, is logged with my reason, and a critical flag is raised.
- **AC4** Given I delete a line. Then the deletion is kept in the change history.

### PUR-05  Filter purchases and export to CSV

**As** anyone **I want** to find and export purchases **so that** I can check them or share them.

- **AC1** Given I filter Nov 2026 and ARC. Then only ARC's November lines show, with totals per currency.
- **AC2** Given I search "PE-131" or "FBA15MY6VJDX". Then the matching lines show.
- **AC3** Given a filtered list. When I press Export CSV. Then I download exactly those lines with ₹ and £ totals.

### PUR-06  Group several products into one shipment box  \[Proposed\]

**As** the India team **I want** to put several purchased products, even from different invoices, into one shipment box **so that** we know exactly what each box contains.

This builds on PUR-01 AC3 and SHP-01 AC2, which link one invoice at a time to a box.

- **AC1** Given invoice PE-131 for ARC has 5 lines: 50 ENO Regular 30's, 40 Colgate Slim Soft, 30 Vicks Inhaler, 20 Himalaya Neem Face Wash 150ml and 10 Betadine. When I tick all 5 and choose "Put in one box" with box 3, FBA15MRYZWHR. Then one shipment is created holding all 5 products, 150 units in total.
- **AC2** Given box 3 exists. When I open it. Then I see its contents: each product, its units, its invoice number and company, and the total of 150 units.
- **AC3** Given ARC lines on invoices PE-131 and PE-140. When I add lines from both to box 3. Then the box lists both, each with its own invoice number.
- **AC4** Given a line of 50 ENO Regular 30's. When I put 30 in box 3 and 20 in box 4. Then each box shows its part and the line shows "50 shipped in 2 boxes". If I try to put 60 in total, the app refuses.
- **AC5** Given one line is for ARC and another for Goenche. When I try to put both in the same Amazon (FBA) box. Then the app refuses: "An Amazon shipment can only hold one company's stock".

## Shipments and receiving (SHP)

### SHP-01  Record a shipment or box with its IDs

**As** the India team **I want** each box to carry its box no., Amazon shipment ID, tracking no. and date **so that** we can follow it to Amazon or the UK.

- **AC1** Given I create box 3 with FBA15MRYZWHR and tracking 15509743236023. Then it shows under Shipments as "In transit" with its products and units.
- **AC2** Given a box is in transit. When I add another purchase to it ("Add to existing"). Then its products appear in that box.

### SHP-02  Record what was received, short or defective

**As** the India team **I want** to record what Amazon or the UK actually received **so that** shortages are claimed and landed cost is right.

- **AC1** Given box FBA15MRYZWHR was sent with 45 units. When I mark it Received on 04 Nov with 0 short. Then it shows "Received" with that date.
- **AC2** Given the same box. When I enter 2 short and 1 defective with remark "case raised". Then it shows "Received, short/defective" and the line shows 42 received.
- **AC3** Given a line has short units but no remark. Then an info flag "Short/defective, no remark" is raised.

### SHP-03  Allow receipts after a month is settled

**As** the India team **I want** to record receipts for boxes sent in a settled month **so that** late arrivals are still tracked.

- **AC1** Given October is settled and an October box arrives in November. When I mark it received with 1 short. Then it saves.
- **AC2** Given the same box. When I try to change its price, quantity or company. Then the app refuses.

### SHP-04  Flag shipments in transit too long

**As** the UK admin **I want** boxes stuck in transit to be flagged **so that** I chase them.

- **AC1** Given a box was sent 22 days ago and is still in transit. Then an "In transit too long" flag is raised (limit 21 days, set in Admin).
- **AC2** Given the box is then marked received. Then the flag clears by itself.

### SHP-05  Track Amazon claims and reimbursements  \[Proposed: screen to be added\]

**As** the UK admin **I want** each lost or damaged unit's case ID, reimbursement ID and £ paid back **so that** I know which claims are still open.

- **AC1** Given 26 units of Colgate Zig Zag were missing (case 12151530462). When the reimbursement 7965309542 of £38.22 is recorded. Then the line shows the case as reimbursed.
- **AC2** Given lines with a case ID but no reimbursement after 30 days. Then they appear in an "Open claims" list.

### SHP-06  FBA box status and units received from Amazon Seller Central  \[Built\]

**As** the UK admin **I want** each FBA box's status and units received pulled from Amazon Seller Central automatically **so that** I see what Amazon has done without checking Seller Central or receiving by hand.

This uses Amazon's Selling Partner API (Fulfillment Inbound: getShipments and getShipmentItemsByShipmentId, still supported in Amazon's published models). CMR, ARC and GOE each have their own Seller Central account, each authorised once; the app's keys (`SPAPI_CLIENT_ID`, `SPAPI_CLIENT_SECRET`) and each company's key (`SPAPI_REFRESH_TOKEN_CMR`, `_ARC`, `_GOE`) live only in Vercel (NFR-08). Caemora (CMR) is connected first (18 Dec 2026); ARC and Goenche follow by adding their keys, with no change to the app.

- **AC1** Given Caemora's Seller Central account is connected and box FBA15MRYZWHR is in it. When Amazon changes its status to Receiving. Then the box shows "Receiving (Amazon)" with the time it was last updated, never more than an hour behind when someone opens Shipments or the box (and at least once a day otherwise; Vercel's plan runs scheduled jobs once a day). Admins and the India team can press **Check Amazon now**.
- **AC2** Given Amazon reports FBA15MRYZWHR as Closed with 45 units shipped and 43 received. Then the receipt (SHP-02) fills in 43 received and 2 short, marked "from Amazon", and data entry only adds the remark.
- **AC3** Given the app has 45 units on the box but Amazon shows 40 shipped (or a product isn't on the Amazon shipment). Then a warning flag "Units sent don't match Amazon" is raised, and the box is not received automatically.
- **AC4** Given Amazon cannot be reached for 24 hours. Then each box shows its last update time, an info flag is raised, and manual receiving still works.
- **AC5** Given a company's Seller Central account is not connected. Then its boxes are received by hand as today and marked "Manual".

### SHP-17  Add a box's Amazon shipment ID; only the super admin changes it  \[Built\]

**As** the UK admin **I want** to type or correct the Amazon shipment ID on a box after it was made **so that** its Amazon status (SHP-06) can be looked up without making the box again.

- **AC1** Given a Caemora FBA box. When I type fba15mryzwhr in **Amazon shipment ID** on the box and save. Then it is saved as FBA15MRYZWHR.
- **AC2** Given I type 15MRYZWHR. When I save. Then it is refused: "doesn't look like an Amazon shipment ID: it starts with FBA, e.g. FBA15MRYZWHR".
- **AC3** Given FBA15MRYZWHR is already on an ARC box, or on another Caemora box with the same box no. When I save it on this box. Then it is refused, saying why.
- **AC4** Given the ID is added or changed. Then the box's Amazon status starts again and Amazon is asked about the new ID at once.
- **AC5** Given a box already has its Amazon shipment ID. Then only the super admin can change or remove it: admins and the India team see it with a 🔒, and the server and the database refuse a change from anyone else.

### SHP-07  Courier tracking link (DPD, Parcelforce, Royal Mail)  \[Proposed\]

**As** the UK admin **I want** to open a box's tracking page in one click **so that** I can check where a parcel is without copying the number into each courier's website.

No paid tracking service: the app links to the courier's own tracking page and does not pull live updates (live tracking is in the Backlog).

- **AC1** Given box 3 has DPD tracking 15509743236023. When I click Track. Then DPD's tracking page for 15509743236023 opens in a new tab.
- **AC2** Given I enter a tracking number. When I save the box. Then I must pick the courier: DPD, Parcelforce, Royal Mail or Other.
- **AC3** Given the courier is Other. Then the number shows without a link, with "Track on the courier's website".

## Landed cost (LC)

### LC-01  Landed cost per unit in ₹ and £

**As** the UK admin **I want** product + courier cost per unit, by company and month, in both currencies **so that** I can price on Amazon and check margins.

- **AC1** Given ARC bought 70 ENO Regular 30's in Nov at ₹260 + ₹130 courier, and the Nov rate is ₹123.96 per £ (LC-03). Then landed cost shows ₹390.00 and £3.15 per unit.
- **AC2** Given an Alibaba line of 25 Shower Filters at £2.74 + £1.31. Then it shows £4.05 per unit and the ₹ equivalent at that month's rate.
- **AC3** Given I search a product. Then I see its landed cost month by month.
- **AC4** Given any filter. When I press Export CSV. Then I download the same rows.

### LC-02  Landed cost per unit actually received

**As** the UK admin **I want** cost per sellable unit when units arrive short or damaged **so that** I see the true cost of what I can sell.

- **AC1** Given 100 units cost ₹39,000 and 4 arrived short. Then cost per unit received shows ₹406.25.

### LC-03  Monthly ₹/£ rate from Wise payments

**As** the UK admin **I want** each month's rate taken from what Wise actually charged **so that** £ figures match the bank.

- **AC1** Given two Nov Wise payments: ₹246,322 for £1,987.20 and ₹160,000 for £1,290.71. Then the Nov rate is ₹406,322 ÷ £3,277.91 = ₹123.96 per £.
- **AC2** Given I type 125 for Nov on the Admin page. Then 125 is used and marked "manual".
- **AC3** Given a month has no payments yet. Then the previous month's rate is used.

**Changed 25 Nov 2026:** applies to purchases invoiced before 25 Nov 2026. From then on, purchases use the ECB daily rate of their invoice date (UI-04).

### LC-06  Landed cost tab removed  \[Built\]

**Decided 12 Dec 2026:** Clayton no longer needs the Landed cost tab.

- **AC1** The menu has no Landed cost item; its page and CSV export are gone (the old address shows "not found"). Products catalogue names are no longer links to it.
- **AC2** Landed cost is still worked out where it is used: Product margins (landed cost per unit) and Refunds & losses (value at landed cost). LC-01 and LC-02's screen goes with the tab; LC-03's monthly rate is unchanged.

### LC-04  See what went up since last month: price, courier and landed cost  \[Proposed\]

**As** the UK admin (payment maker) **I want** to see, per product, how the product price, the courier per unit and the landed cost per unit changed from the last month it was bought **so that** I can question the supplier before I pay.

Where a month has several prices for the same product and company, the average weighted by units is used. Amounts stay in their own currency (NFR-04).

- **AC1** Given ARC bought ENO Regular 30's in Oct at ₹250 + ₹120 courier and in Nov at ₹260 + ₹130. When I open Cost changes for Nov 2026. Then the row shows price ₹250 → ₹260 (+₹10, +4.0%), courier ₹120 → ₹130 (+₹10, +8.3%) and landed cost ₹370 → ₹390 (+₹20, +5.4%).
- **AC2** Given Cost changes for Nov 2026 and supplier Peace. When I tick "Increases only". Then only products whose price, courier or landed cost went up are listed, largest ₹ increase in landed cost first.
- **AC3** Given ENO Regular 30's was bought in Sep and Nov but not in Oct. When I open Cost changes for Nov 2026. Then it is compared with Sep and labelled "vs Sep 2026".
- **AC4** Given Himalaya Neem Face Wash 150ml was first bought in Nov. Then it shows "New this month" and no change.
- **AC5** Given an Alibaba Shower Filter went from £2.74 to £2.90. Then the change shows as +£0.16 (+5.8%), in £, not converted to ₹.

### LC-05  Question a supplier about an increase  \[Proposed\]

**As** the UK admin (payment maker) **I want** to mark an increase as queried with the supplier and record their answer **so that** no increase is paid without an explanation.

- **AC1** Given ENO Regular 30's courier went from ₹120 to ₹130 in Nov (LC-04). When I press "Query supplier" and write "Why +₹10 courier per unit?". Then the row shows "Queried" with my note and today's date.
- **AC2** Given Peace replies that the box size changed. When I record the reply and choose "Accepted". Then the row shows "Accepted" and leaves the Open queries list.
- **AC3** Given Peace agrees the ₹10 was an overcharge on 70 units. When I choose "Credit due". Then the row shows "Credit due ₹700" until a credit note is linked to it (REC-03).
- **AC4** Given three queried Peace products for Nov 2026. When I press "Export for supplier". Then I download those three rows with old and new price, courier and my question, in ₹.

## Reconciliation, payments and settled months (REC)

### REC-01  Balance owed per company, supplier and month

**As** the UK admin **I want** to see what each company owes each supplier every month **so that** I pay the right amount from the right bank account.

- **AC1** Given Goenche bought ₹208,497 from Peace in Oct, had a ₹1,086 credit note and paid ₹270,000, and it started Oct owing ₹3,330. Then Oct closing shows −₹59,259 (in credit).
- **AC2** Given Oct closing is −₹59,259. Then Nov opening is −₹59,259.
- **AC3** Given all companies are shown. Then a Total row adds them up for that supplier.
- **AC4** Given I am data entry. Then I cannot open Reconciliation or see payments.

### REC-02  Record payments and the account that paid

**As** the UK admin **I want** to record each Wise/Revolut/Amex payment with the bank account it left **so that** payments made from another company's account are visible.

- **AC1** Given I add ₹160,000 for ARC, paid from ARC, £1,290.71, Wise ref 2497343413. Then it appears under ARC as paid from "own".
- **AC2** Given a payment for ARC was paid from Caemora's account. Then it is highlighted as paid from CMR.
- **AC3** Given a payment has no date, method or £ amount. Then it shows as Unconfirmed and is not deducted until I press "Confirm paid".

### REC-03  Credit notes, for one or all companies

**As** the UK admin **I want** to record supplier credit notes **so that** overcharges reduce what we owe.

- **AC1** Given a ₹2,730 credit for ARC in Oct ("Excess billing on ARC"). Then ARC's Oct balance falls by ₹2,730.
- **AC2** Given a ₹6,786 credit for all companies in Nov. Then it shows on its own row and reduces the supplier Total only.

### REC-04  Settle and reopen a month

**As** the UK admin **I want** to close a month once it is paid and checked **so that** nobody changes it afterwards by mistake.

- **AC1** Given October is open. When I press "Settle October 2026". Then it shows as settled and data entry can no longer change its money fields.
- **AC2** Given October is settled. When I reopen it with reason "Late invoice from Peace". Then it opens and a critical flag records who reopened it and why.

### REC-05  Attach invoices and payment receipts  \[Proposed\]

**As** the UK admin **I want** to upload the supplier invoice against each purchase and the receipt against each payment **so that** I have the proof to hand when I reconcile and when a supplier disputes an amount.

- **AC1** Given invoice PE-131. When data entry uploads PE-131.pdf. Then every line of PE-131, including ENO Regular 30's, shows a paperclip that opens the file in one tap.
- **AC2** Given the ₹160,000 ARC payment with Wise ref 2497343413. When I upload the Wise receipt. Then it shows on the payment and on ARC's November Reconciliation row.
- **AC3** Given November has 5 payments and 2 have no receipt. Then Reconciliation shows "2 payments without a receipt" for November.
- **AC4** Given I upload a PDF, JPG, PNG or Word file up to 10 MB. Then it saves. Given a 25 MB file. Then the app refuses: "Files must be 10 MB or less".
- **AC5** Given I am data entry. Then I can upload and open invoices but never see payment receipts. A deleted file stays in the audit trail (ACC-03).

### REC-06  Opening and closing payments, linked to the month's invoices  \[Proposed\]

**As** the UK admin **I want** to record each supplier's opening payment and closing payment per company and month, linked to that month's invoices **so that** I pay the right balance from each company's account and every invoice shows the payments and receipts that covered it.

How it works today: the supplier spreads items across several companies, sends a rough opening amount for each company, then at closing sends the remaining amount per company.

- **AC1** Given Peace asks for an opening amount of ₹100,000 for ARC for Nov 2026. When I record it as an Opening payment for ARC, Peace, Nov 2026. Then it shows as Opening and reduces ARC's November balance.
- **AC2** Given ARC's November Peace invoices total ₹250,000, with a ₹2,000 credit note and the ₹100,000 opening payment. Then the app shows Closing due ₹148,000.
- **AC3** Given Peace's closing figure for ARC is ₹150,000. When I enter it. Then the app shows the ₹2,000 difference from its own ₹148,000 before I pay.
- **AC4** Given I record the ₹148,000 Closing payment with its Wise receipt. Then every November Peace invoice for ARC, e.g. PE-131, lists both the opening and closing payments and their receipts (admin and viewer only).
- **AC5** Given invoice PE-131 has lines for both ARC and Goenche. Then ARC's payments link only to ARC's lines and Goenche's payments only to Goenche's lines.

### REC-07  Track money owed back to personal accounts (Clayton, Alroy)  \[Proposed\]

**As** the UK admin **I want** payments made from the Clayton or Alroy personal accounts recorded as owed back by the company they paid for **so that** each person is repaid exactly what they put in.

- **AC1** Given a ₹50,000 Peace payment for ARC was paid from Clayton's personal account for £403.36. When I record it with "Paid from: Clayton (personal)". Then it reduces ARC's balance with Peace and shows "ARC owes Clayton £403.36".
- **AC2** Given ARC owes Clayton £403.36. When I record a repayment of £403.36 from ARC's account to Clayton. Then ARC owes Clayton £0.00 and the item is closed.
- **AC3** Given amounts owed to both Clayton and Alroy by several companies. When I open "Owed to personal accounts". Then I see a total per person and per company, in £.
- **AC4** Given I am data entry. Then I cannot see personal-account payments or amounts owed.

### REC-08  Reconciliation for one company

**As** the UK admin **I want** to filter Reconciliation by company **so that** I can see, for example, only Caemora: what it owes the supplier, what it paid and how many boxes were sent for it.

- **AC1** Given Peace has purchases and payments for Caemora and ARC in Jan 2027. When I choose Company "Caemora Ltd". Then only Caemora's balance row, payments and credit notes (plus credit notes for all companies) are shown, with no supplier total. "All companies" shows everything as before.
- **AC2** Given 3 boxes were sent for Caemora in Jan 2027 with Peace's goods in them. When I choose Caemora. Then "Boxes sent · 3 boxes" lists each box with its sent date, units, goods, courier, total, paid, left to pay and Paid / Part paid / Unpaid, and a total row.

### REC-09  Balance due before and after each payment

**As** the UK admin **I want** each payment to show what was owed before it and after it **so that** I can see straight away what is still due.

- **AC1** Given Caemora started Jan owing ₹50,000, bought ₹3,00,000, had a ₹10,000 credit note and paid ₹1,00,000 on 5 Jan and ₹1,40,000 on 20 Jan. Then the 5 Jan payment shows due before ₹3,40,000 and after ₹2,40,000, and the 20 Jan one ₹2,40,000 and ₹1,00,000 (the closing due).
- **AC2** Given a payment is not confirmed yet. Then it is not deducted: due before and after are the same, marked "not deducted yet".

### REC-10  A simpler Reconciliation

**As** the UK admin **I want** Reconciliation to show clearly how much is due **so that** I don't have to work it out from rows that don't add up.

- **AC1** Given in Dec 2026 Caemora owed Peace ₹1,35,099 at the start, bought ₹64,675 and paid ₹1,82,474, and ARC owed ₹8,88,454 from November with nothing in December. Then both companies are listed (ARC with ₹8,88,454 owed at the start and due) and the ₹ total is the sum of the rows: ₹10,23,553 + ₹64,675 − ₹1,82,474 = ₹9,05,754. A company owing nothing and with nothing this month is not listed. ₹ and £ are separate tables, ₹ first. With one company chosen, only that company (and credit notes for all companies) is listed.
- **AC2** Given the month above. Then the screen starts with "Balance due ₹9,05,754", then the table Owed at start of month + Bought this month − Credit notes − Paid this month = Balance due.
- **AC3** Given Caemora bought Box 1 (₹47,375) and Box 3 (₹17,300) in Dec. Then "Bought this month · 2 boxes" lists them with goods, courier, total, left to pay and Paid / Part paid / Unpaid (and products not in a box yet), ending with "Total ₹ … ₹64,675", the same as "Bought this month". Each currency has its own total row.
- **AC4** Given the ₹1,82,474 payment was added on Reconciliation (not on Pay supplier). Then it shows "on account" under Paid for, and "₹1,82,474 paid this month is not linked to a box (on account)" shows under the boxes. The Reconciliation payment form is titled "Add payment on account" and points to Pay supplier for paying boxes.

This changes REC-08 AC2: the boxes listed are those holding this month's purchases (so they add up to "Bought this month"), not the boxes whose shipment is dated this month.

### REC-11  Reconciliation from the month's boxes

**As** the UK admin **I want** Reconciliation to show this month's boxes, what has been paid on each and what is left to pay **so that** the figure at the top and the boxes underneath are the same and I can see exactly what to pay.

- **AC1** Given Caemora bought Box 1 (₹47,375) and Box 3 (₹17,300) and a £270.84 box from Peace in Dec 2026. Then "Left to pay (₹) ₹64,675 · Bought ₹64,675 − paid ₹0" and "Left to pay (£) £270.84" show at the top, and the boxes table lists each box with Rupees (₹) Total / Paid / Left to pay and Pounds (£) Total / Paid / Left to pay in separate columns, ending with totals equal to the figures at the top. There is no "owed at start of month".
- **AC2** Given those boxes. When I add a ₹50,000 payment for Caemora on Reconciliation. Then it is taken off the oldest box first: Box 1 paid (₹0 left), Box 3 part paid with ₹14,675 left, and left to pay at the top becomes ₹14,675.
- **AC3** Given ₹14,675 is left. When I add a ₹20,000 payment. Then Box 3 is paid, left to pay is ₹0, and the payment shows ₹5,325 "Not matched" with a note at the top. A payment added before this change (not matched to any box) shows its whole amount as Not matched with a "Match to boxes" button that takes it off the boxes still to pay, oldest first.

This replaces REC-09 (due before / after each payment) and REC-10 (balance due with owed at start of month). Credit notes are listed but not taken off any box.

### REC-12  Reconciliation only shows; paying is on Pay supplier

**As** the UK admin **I want** one place to pay **so that** I don't wonder which screen to use.

- **AC1** Given I open Reconciliation. Then there is no payment form; under Left to pay there is a **Pay boxes** button that opens Pay supplier for that supplier (and company). Credit notes are still added here, and older payments not matched to a box can still be matched ("Match to boxes").

This changes REC-11 AC2/AC3: payments are no longer added on Reconciliation.

### REC-13  The month at a glance on Reconciliation  \[Built\]

- **AC1** At the top of Reconciliation, for the month: bought in ₹ and £, paid and left to pay, across all suppliers (the same strip as PUR-20).

### REC-14  Chart of purchases in ₹ and £  \[Built\]

- **AC1** **Purchases month by month**: two bar charts, ₹ and £, for the last 1, 3, 6 (default) or 12 months up to the chosen month; the paid part of each bar is solid, the chosen month outlined; hover shows the figures and a table lists them.

### REC-15  Paid from each company  \[Built\]

- **AC1** **Paid from each company** for the month: a card per company that paid, with £ that left its account and ₹ sent, and a bar comparing them, largest first.

### PUR-09  New purchase is a box

**As** the India team **I want** to enter a purchase as a box with as few fields as possible **so that** each box is ready to be paid for.

- **AC1** Given Caemora's boxes are numbered 1 and 3. When I open New purchase for Caemora. Then "New box" is chosen and the box no. is 4 (I can type over it).
- **AC2** Given a new box. Then Date sent (today to start with), and box weight are required; Amazon shipment ID, tracking no. and courier are under "More details" (optional). Saving without a date sent says "Enter the date the box was sent." (Changed by PUR-13/14/15: date sent and weight are optional, the Amazon shipment ID comes with the FBA destination, and tracking no. and courier are shown, optional.)
- **AC3** (Changed by PUR-18: saving now stays on Purchases with the new purchase on top; the box opens from there.) Given I save the box with 2 products. Then the box's page opens with "Purchase saved: 2 products in this box" and Total (goods + courier), Paid, Left to pay and Unpaid; an admin sees **Pay this box**.

### PUR-12  Codes and supplier on Purchases  \[Built\]

- **AC1** Each product on Purchases (by shipment and the plain list, and on the phone) shows its FNSKU, ASIN and SKU for the line's company, and its supplier. A missing code shows "No FNSKU" / "No ASIN" / "No SKU" highlighted.
- **AC2** **Change supplier** on a box changes the supplier of all its products at once (each line can still be changed on its own page).

### PUR-13  Destination: FBA or FBM  \[Built\]

- **AC1** A new box has **Destination \***: **FBA: Amazon warehouse** (then **Amazon shipment ID \*** is required: "An FBA box goes to an Amazon warehouse: enter its Amazon shipment ID (FBA…).") or **FBM: home** (Address: Home – Collingtree, Northampton, the only one for now).

### PUR-14  Date sent and weight optional  \[Built\]

- **AC1** Date sent (today to start with) and box weight can be left blank when a box is made (New purchase, New shipment, Put in a box). A weight that is entered must still be above 0 and at most 100 kg. Supplier checks use the assumed weight (23 kg) for a box without one, as before.

### PUR-15  Tracking number optional, flagged  \[Built\]

- **AC1** Tracking no. is optional; left blank, the form says "No tracking number: this box will be flagged as a to-do until it is added." A box in transit with no tracking number (or NA/TBA) raises the **No tracking number** flag, a to-do for whoever entered it, which clears when the number is added or the box is received. Boxes already in transit when this arrived get the flag but no to-do.

### PUR-16  Products only from the catalogue; cost locked  \[Built\]

- **AC1** New purchase no longer creates products. A product that isn't found says it is not in the Products catalogue and to add it there first (with a link).
- **AC2** Each product's price and courier per unit are its agreed figures in the Products catalogue, shown locked; the server takes them from the catalogue whatever is sent. A product without agreed figures, or whose figures are in another currency than the purchase (e.g. $ for a ₹ purchase), can't be saved until that is put right. They can't be changed on a saved line either; a different figure is changed on the product (a change waits for the super admin, PRD-12).

### PUR-17  More products in one box; codes on New purchase  \[Built\]

- **AC1** After a product is added the search closes and **+ Add another product to this box** opens it again, for as many products as the box holds. Each product shows its CAE ID and its FNSKU, ASIN and SKU for the company; missing ones are highlighted ("No ASIN"), with a note to add them on the product's page.

### PUR-18  Stay on Purchases after saving  \[Built\]

- **AC1** Saving a purchase returns to Purchases (the invoice's month) with "Saved N lines" and the new purchase at the top: boxes are listed by when their products were last entered, newest first.

### PUR-19  Price and courier locked, also in the database  \[Built\]

**As** the UK admin **I want** a product's price and courier per unit locked during a purchase **so that** only the figures set in the Products catalogue are used.

- **AC1** The database refuses a change to a saved purchase line's price, courier per unit or currency, from any screen or by anyone (the super admin too): "Price and courier per unit come from the Products catalogue and can't be changed on a purchase". The rest of the line can still be corrected. (New lines take the catalogue figures, PUR-16 AC2.)
- **AC2** On New purchase the price and courier per unit are shown as fixed figures with a 🔒, not as boxes that look editable, with "fixed by the Products catalogue (locked)"; the line edit form labels them 🔒 too.

*Changed 19 Dec 2026 by PUR-22: on New purchase they are now boxes filled in from the catalogue that can be typed over, with a reason when they differ. AC1 (a saved line can't be changed) and the 🔒 on the line edit form stay. PUR-16 AC2 changes the same way.*

### PUR-21  Variants on New purchase  \[Built\]

**As** the India team **I want** a variant made in the Products catalogue (a colour, a pack size) to show on New purchase **so that** I can buy it as soon as it is created.

On 19 Dec 2026 Clayton made a variant under a parent in the Products catalogue and couldn't find it on New purchase: PRD-25 only allowed the parent. This replaces PRD-25.

- **AC1** Given a parent "Pilot G2 pen" with a variant "Pilot G2 pen - Blue". When I type "Pilot", "Blue", the variant's CAE ID (CAE-00001-A), FNSKU or ASIN on New purchase. Then the variant is listed as itself, marked "Variant of Pilot G2 pen".
- **AC2** When I add the variant and save. Then the purchase line is for the variant, at the variant's own price and courier per unit from the catalogue; neither the app nor the database refuses it.

### PUR-22  Price and courier typed, with a reason when not as agreed  \[Built\]

**As** the India team **I want** to enter the price and courier actually charged **so that** a changed price can be recorded, **and as** the UK admin **I want** any figure that isn't the catalogue's flagged with its reason **so that** I can check it.

- **AC1** Given a product with an agreed ₹80 + ₹10 courier per unit. When I add it on New purchase. Then Price/unit shows 80 and Courier/unit 10, both boxes I can type over, with "✓ As agreed in the Products catalogue".
- **AC2** When I type 90 (or change the courier, or the purchase is in another currency than the catalogue's, or the product has no agreed cost). Then the line says "⚠ Not as agreed in the Products catalogue (₹80.00 + ₹10.00 courier per unit). This line will be flagged for review. Reason it differs \*", and the purchase can't be saved without a reason (the database refuses it too).
- **AC3** When I give the reason and save. Then the line keeps the price typed and the reason (shown, and correctable, on the line's page), and a **Not as agreed in the catalogue** warning is raised on it: "Toothbrush: ₹90.00 + ₹12.00 courier per unit is not as agreed in the Products catalogue (₹80.00 + ₹10.00). Reason: …". A saved line's price and courier still can't be changed (PUR-19 AC1).

### PUR-23  New product on top  \[Built\]

- **AC1** Given a purchase with 10 products. When I press **+ Add another product to this box** and choose one. Then it appears at the top of the list, just under the search, not at the bottom.

### PUR-24  Every problem at once; land on Purchases  \[Built\]

On 19 Dec 2026 a missing shipment ID, then a missing quantity, then a missing reason were each shown only after another press of Save.

- **AC1** Given the FBA ID, a quantity and a reason are missing. When I press **Save purchase**. Then all three are listed together ("Before saving, put these right: …"), naming the product for each; the server returns every problem it finds too.
- **AC2** When it is saved. Then I land on Purchases (the invoice's month) with "Saved N lines" and the purchase at the top (PUR-18, fixed by UI-09 on 18 Dec 2026).

### PUR-25  Correct a saved quantity  \[Built\]

**As** the India team **I want** to correct a quantity after saving (10 that should have been 15) **so that** mistakes are put right.

The line page could already change the quantity, but was only reached by clicking the product's name; on the box, raising "Sent" above the purchase was refused ("Only 10 of 10 units are left to put in a box").

- **AC1** Every purchase line on Purchases (grouped and list views, phone and desktop) and in a box has **✎ Edit**, which opens "Edit purchase line", where the quantity is changed (10 → 15); its box follows.
- **AC2** Given a line of 15 all in one box that is still in transit. When I change Sent on the box to 18. Then the purchase line becomes 18 too. Lowering Sent still leaves the rest of the line out of a box (PUR-06), and a line split across boxes is not raised from one box.

### PUR-20  Month totals at the top of Purchases  \[Built\]

**As** the UK admin **I want** the month's spend at the top of Purchases **so that** I see what we bought and what is still to pay.

- **AC1** When a month is chosen, a strip shows **Bought in rupees**, **Bought in pounds**, **Paid** and **Left to pay** (each in ₹ and £), and "✓ All paid" or "Still to pay". Choosing another month (or a company or supplier) changes it. Shown to those who can see money.

### PAY-07  One simple way to pay

**As** the UK admin **I want** to see every unpaid box and tick the ones I am paying **so that** paying needs no other choices.

- **AC1** Given Peace has unpaid boxes for Caemora from Nov and Dec. When I open Pay supplier for Peace and Caemora. Then every box with something left to pay is listed, oldest first, with no payment type or month to choose. When I arrive from "Pay this box" on Box 1, Box 1 is already ticked and the amount is its left to pay.
- **AC2** Given I pay on 6 Jan 2027. Then the payment is filed under Jan 2027 on Reconciliation.

This replaces PAY-02 (opening / closing payments).

### PUR-10  Fresh start for purchases  \[Built\]

**As** the UK admin **I want** the old purchases and boxes deleted **so that** I can enter them again cleanly, every product chosen by its CAE ID.

- **AC1** Given the old purchases (1,245 lines, 275 boxes, 163 payments). When the update is run in the SQL editor. Then every purchase, box, payment, credit note and courier bill, and the to-dos raised from them, are deleted; copies are kept first in `*_backup_20261212` tables; the products catalogue and Product margins are not touched; the audit log records it. New purchases and boxes then work as normal.

### SHP-10  One box name a month  \[Built\]

**As** the UK admin **I want** each box name used once a month **so that** "Box 1" always means one box.

- **AC1** Given Goenche has Box 7 in Dec 2027. When anyone saves another Box 7 (or " box 7 ") in Dec 2027, for any company. Then it is refused: "Box 7 already exists for Dec 2027. Each box needs its own name in a month." Box 7 in Jan 2028 is fine. New purchase suggests one after the month's highest number.

### SHP-11  Closed boxes  \[Built\]

- **AC1** Given a received box. When I set its status to **Closed**. Then it shows Closed (on the box and on Shipments, with its own filter) and still counts as received, for stock as well.

### SHP-12  Shipments shows all boxes first  \[Built\]

- **AC1** When I open Shipments. Then All is selected and every box is listed; I can choose In transit, Received short/defective, Received, Closed, Lost or Cancelled.

### PUR-11  Supplier on each box on Purchases  \[Built\]

**As** the UK admin **I want** each box on Purchases to say who we bought it from **so that** I don't have to open each line to find the supplier.

- **AC1** Given Box 3 holds products bought from Peace Enterprises. When I open Purchases (By shipment). Then Box 3's header shows "Supplier: **Peace Enterprises**" under the company, destination and status. A box with products from two suppliers shows "Suppliers: Folkbella, Peace Enterprises"; lines with no supplier add nothing.

### SHP-15  Live tracking of a box  \[Built\]

**As** the UK admin **I want** a box's UK tracking number to show the carrier's own status **so that** I know where each box is without checking Royal Mail, Evri, DPD, DX or UPS one by one.

- **AC1** Given a box is saved with a UK tracking number (from the label the supplier sends). Then CIMS asks the tracking service (17TRACK), which works out the carrier from the number (Royal Mail, Parcelforce, Evri, DPD, DX, UPS, Yodel, InPost, DHL, FedEx …), and the box shows a **Tracking** card: carrier, status (e.g. In transit, Out for delivery, Delivered 12 Dec 10:41, Problem: check with the carrier), the latest update with its place and time, and all updates on request.
- **AC2** Boxes on their way are checked again once a day, and whenever Shipments or a box is opened more than 4 hours after their last check (changed 15 Dec 2026: was every 4 hours by a scheduled job, which Vercel's plan refuses), until the carrier says delivered (or 60 days pass); received, closed and cancelled boxes are not. Admins and the India team can press **Refresh** to check now. A new tracking number starts again.
- **AC3** The Shipments list shows each box's tracking status; a box the carrier has delivered but that isn't received in CIMS shows **Delivered, not received yet** (amber), and its page says to count it and mark it received.
- **AC4** The tracking number opens the carrier's own tracking page (Royal Mail, Parcelforce, Evri, DPD, UPS, Yodel) or 17TRACK's page for any other. Until the 17TRACK key is added, the card says live tracking isn't switched on yet and the link still works.
- **AC5** The 17TRACK key is kept in Vercel and never reaches the browser; only the server stores tracking results; everyone who can see a box can read them.


### SHP-16  Shipments by purchase date, newest first  \[Built\]

**As** the UK admin **I want** the box cards on Shipments ordered by when the purchase was entered, latest first **so that** the newest purchases are at the top, whatever date they were sent.

- **AC1** Shipments lists boxes by when their purchase was entered (the newest purchase line in the box; a box with no products yet: when the box was made), newest first. Two at the same time: the newer box first. Filters and status tabs keep this order.
- **AC2** Each card shows **Purchased 14 Dec 2026, 18:20** (UK time) clearly, in a highlighted label; the date sent stays on the card ("sent 12 Dec 2026"), with days on the way or the date received. A note above the list says it is newest purchases first.

### SHP-14  Supplier details on the box  \[Built\]

**As** the UK admin **I want** a box to show its supplier's details **so that** I can contact them about the box straight away.

- **AC1** When I open a box. Then a **Supplier** card (Suppliers when there are more) shows each supplier of its products, from the supplier catalogue: name (opens the supplier's page), supplier ID, type, city and country, contact person, phone (tap to call), email (tap to email), and lead time and payment terms when filled in.

### SHP-13  Box cost breakdown  \[Built\]

**As** the UK admin **I want** a box to show what each product cost and what the courier cost **so that** I can check what I owe the supplier before paying.

- **AC1** Given Box 1 holds 10 × Colgate Gentle Enamel Expert at ₹20 + ₹49.50 courier per unit and 10 × uni-ball pens at ₹0 + ₹49.50. When I open the box. Then **Cost breakdown** lists each product with units, product cost per unit, product cost (₹200 and ₹0), courier per unit, courier (₹495 each), total, paid and left to pay, and a Total row: product cost ₹200, courier ₹990, total ₹1,190, the same as at the top of the box.
- **AC2** Products in ₹ and £ are shown in separate tables, each with its own total.
- **AC3** Only those who can see money (admins and viewers) see it, like Total / Paid / Left to pay.

### PAY-09  Paise and pence never rounded off  \[Built\]

- **AC1** Given a box of ₹12,345.67. Then Purchases, the box, Pay supplier and Reconciliation show ₹12,345.67 (not ₹12,346); whole rupees still show without .00 (₹12,345).
- **AC2** An amount typed on Pay supplier as "1,234.56" or "₹12,00,000.75" is saved with its decimals.


### PAY-10  Change a payment and the boxes it paid  \[Built\]

**As** the UK admin **I want** to correct a payment I recorded, including which boxes it paid **so that** one transfer that paid several boxes is shown as one payment against all of them.

- **AC1** Given Wise transfer of ₹1,99,508 that paid boxes …FY6 (₹67,922), …ZLG9 (₹61,215) and …ZVTYXM (₹70,371) was recorded as ₹67,922 against …FY6. When an admin presses **Change** on the payment (Reconciliation → Payments, or "Change payment" on the box) and sets the amount to ₹1,99,508, the £ that left the account and the transfer number, and ticks the three boxes. Then it is still one payment, and the three boxes show Paid; Reconciliation says it paid all three.
- **AC2** The page lists the boxes the payment pays (ticked) and every box of that supplier and company with something left to pay, with what other payments already paid on each. The payment is matched to the ticked boxes oldest first, as on Pay supplier; before saving it shows what each ticked box will get, any of the payment that will not be matched, and any of the ticked boxes still left to pay. Unticking a box makes it unpaid again (by this payment).
- **AC3** The amount, date and "paid with" are required; a payment in a settled month needs a reason (and is flagged, as any change there). Only admins can change a payment (the database refuses others). Every change is in the Audit log.

### PAY-11  How a paid box was paid  \[Built\]

**As** the UK admin **I want** a paid box to show which payment paid it **so that** I can see it was paid by Wise with transaction number so-and-so, not just "Paid".

- **AC1** A box's page shows each payment that paid it, so it stands out (green box): **Paid by Wise · Transaction 123456 · on 14 Dec 2026**, the £ that left the account and the rate, and "₹61,215 of one payment of ₹1,99,508, which also paid FBA15MZVZFY6, FBA15MZVTYXM". A payment with no transaction number says so. Admins get "Change payment" there.
- **AC2** On Reconciliation, each box's Paid / Part paid label has how it was paid underneath (method, reference, date, and its share of a payment that paid several boxes).
- **AC3** On Purchases, the method, reference and date show beside each box's Paid label.

### PAY-12  One payment, several boxes, shown as one  \[Built\]

**As** the UK admin **I want** a payment that paid several boxes to be shown clearly as one payment covering them **so that** I don't have to compare reference numbers to see that the three boxes were paid by one transfer.

- **AC1** On Reconciliation's box table, the boxes one payment paid are kept together under a blue band: **ONE PAYMENT · 3 BOXES**, the amount, how it was paid (Wise · ref … · date), the £ that left the account and (admins) **Change payment**. Lines with arrows run from the band to each of its boxes, and each box says what the payment paid on it ("₹70,371 from the payment above").
- **AC2** Under the boxes, the sum: **₹1,99,023 = ₹70,371 + ₹61,215 + ₹67,437**, adding any part on boxes in another month ("(other month)") and any part not on a box yet (amber), so it always adds up to the payment. A payment that paid only one box is shown as before.
- **AC3** A box's page, in its green **Paid by …** panel, lists every box the payment paid, each linked (this box marked) with the amount on it, and any part not on a box.
- **AC4** In Payments this month, such a payment is marked **One payment · 3 boxes**.

### PAY-13  A rupee payment's rate is checked  \[Built\]

**As** the UK admin **I want** a payment whose £ figure is mistyped to be caught **so that** it can't make the month's Wise rate wrong (December showed £1 = ₹182.47).

- **AC1** Saving or changing a rupee payment whose ₹ ÷ £ that left the account is more than 10% away from the ECB rate on its date (or the last one published in the week before) is refused: "That is ₹182.47 per £1, more than 10% away from the ECB rate of ₹120.00 on 11 Dec 2026. Check the ₹ amount and the £ that left the account." Changing a payment's other details is not affected; with no ECB rate that week there is nothing to compare with.
- **AC2** On Pay supplier, under **£ that left the account**, "= ₹… per £1" shows as the figures are typed.

### FX-03  The monthly Wise rate made clear and checked  \[Built\]

- **AC1** On the dashboard the month's Wise rate reads **£1 = ₹…**, with where it comes from: "from 3 rupee payments: ₹5,25,000 sent for £4,370.70", or "set by hand on Admin".
- **AC2** When it is more than 10% away from today's ECB rate it is red and a panel says "doesn't look right", how far out it is, and (admins and viewers) lists the month's rupee payments, each with its own £1 = ₹…, the ones that don't fit marked, with **Correct this payment** for admins. A rate set by hand says to clear it on Admin.
- **AC3** The month's Wise rate is worked out again whenever a payment is saved, changed or removed (before, only on import or when a hand-set rate was cleared). A rate set by hand is never overwritten, and no month's rate is deleted.

### PAY-08  Paid in green, left to pay in red  \[Built\]

**As** the UK admin **I want** part payments to stand out **so that** I see at once what is paid and what is still owed.

- **AC1** Given a box worth ₹10,000 with ₹5,000 paid. Then on the box, Purchases, Pay supplier and Reconciliation the ₹5,000 paid shows in green and the ₹5,000 left to pay in red. A fully paid box shows ₹0 left in green.

## Flags, access and import (FLG, ACC, IMP)

### FLG-01  Automatic flags on purchases, shipments and payments

**As** the UK admin **I want** problems raised for me automatically, on save and every night **so that** I don't have to check every row.

- **AC1** Given ENO Regular 30's was ₹260 in Oct. When a Nov line is saved at ₹275 (+5.8%). Then a "Price changed" warning flag is raised.
- **AC2** Given ENO Regular 30's courier was ₹130 per unit in Oct. When a Nov line is saved at ₹135. Then a "Courier changed" warning flag is raised.
- **AC3** Given a line with price ₹120. When it is saved with courier ₹150 per unit. Then a "Courier above product price" warning flag is raised.
- **AC4** Given Vicks Inhaler's rate card is ₹30 per unit from Nov 2026. When a Nov line of 100 units is saved at ₹35 courier per unit. Then a critical "Courier above rate card" flag is raised showing a ₹500 overcharge.
- **AC5** Given a line is saved with no invoice number. Then a "No invoice number" warning flag is raised.
- **AC6** Given a line is saved with a blank or ₹0 price. Then a critical "No price" flag is raised.
- **AC7** Given currency is ₹. When a line is saved at ₹2.60. Then a "Looks like £ entered as ₹" warning flag is raised (any ₹ price under ₹20).
- **AC8** Given box 3 has tracking 15509743236023. When box 4 is saved with the same number. Then a "Duplicate tracking number" warning flag is raised.
- **AC9** Given October 2026 is settled. When an admin changes a price there with reason "Corrected invoice". Then a critical flag records who made the change and why.
- **AC10** Given a "No invoice number" flag is open on a line. When invoice number PE-131 is added. Then the flag resolves by itself.

### FLG-02  Flags inbox

**As** the UK admin **I want** one list of open flags I can work through **so that** nothing is missed.

- **AC1** Given open flags exist. Then I can filter by type, severity and status and open the line each refers to.
- **AC2** When I press Acknowledge or Resolve. Then the flag moves to that list.
- **AC3** When I mark all flags before Nov 2026 as seen (Admin page). Then imported history leaves the inbox but stays on record.
- **AC4** Given I am data entry. Then I see purchase and shipment flags only, never payment flags.

### ACC-01  Logins, roles and activation

**As** the UK admin **I want** to control who can log in and what they can do **so that** data entry cannot see or change money.

- **AC1** Given a new login is created. Then it is inactive and shows "Waiting for access" until I activate it.
- **AC2** Given I set Tanvi to Data entry and tick Active on the Admin page. Then she can enter purchases and see Landed cost, but cannot see Reconciliation or payments.
- **AC3** Given a Viewer. Then they can read everything and change nothing.

**Changed 22 Nov 2026:** data entry can now see landed cost (LC-01, LC-02), but still not payments or reconciliation. AC2 needs re-testing.

### ACC-02  Change my password

**As** any user **I want** to change my own password **so that** I can keep my login secure without asking an admin.

- **AC1** Given I am logged in. When I set a new password of 10+ characters on My account, typed twice. Then it changes and my next login uses it.

### ACC-03  Audit trail of every change, by user  \[Agreed\]

**As** the UK admin **I want** one screen showing every change, with the login of the person who made it **so that** I know who changed what, when and why. This builds on NFR-03, which records the changes.

- **AC1** Given Tanvi changes the quantity on invoice PE-131 from 50 to 70 at 14:05 on 21 Nov 2026. When I open Audit trail. Then I see Tanvi (Data entry), 21 Nov 2026 14:05, PE-131 ENO Regular 30's, Quantity 50 → 70, and her reason.
- **AC2** Given changes by Tanvi and Clayton in Nov. When I filter user Tanvi and Nov 2026. Then only Tanvi's November changes show, and I can export them to CSV.
- **AC3** Given a purchase line was deleted. Then the audit trail shows who deleted it, when, and every value it had.
- **AC4** Given I am admin or anyone else. When I try to edit or delete an audit entry. Then the app refuses: the audit trail can never be changed.
- **AC5** Given I am data entry. Then I see only changes to purchases, shipments and products, never payment changes (as FLG-02 AC4).

### ACC-04  Login history for each user  \[Agreed\]

**As** the UK admin **I want** to see who is logged in and each user's login history **so that** every change can be traced to one person and shared logins are spotted.

- **AC1** Given I am logged in. Then every screen shows "Logged in as \<name> (\<role>)" at the top.
- **AC2** Given Tanvi logged in at 09:12 on 21 Nov 2026 from her laptop. When I open Admin > Users > Tanvi. Then I see her last login, 21 Nov 2026 09:12, and a list of her logins with date, time and device.
- **AC3** Given 3 failed password attempts for Tanvi. Then they show in her login history and a warning flag is raised.
- **AC4** Given Tanvi's login is used on two different devices at the same time. Then a warning flag "Possible shared login" is raised.

### IMP-01  Import MIT-2026.xlsx with totals checked

**As** the UK admin **I want** Jan–Nov 2026 loaded from MIT-2026.xlsx only if every total matches the sheet **so that** the app starts from figures I trust.

- **AC1** Given the Jan–Nov 2026 tabs. When the import runs. Then 1,245 purchase lines, 275 shipments, 163 payments and 5 credit notes are loaded.
- **AC2** Given any month × company × currency total differs from the sheet. Then nothing is saved and the difference is reported.
- **AC3** Given the import has already run. When it is run again. Then it refuses ("Purchases already exist").

### FLG-06  Issues: mine first, unassigned, three statuses  \[Built\]

**As** anyone using Issues **I want** my own to-dos first **so that** I see what I have to do.

- **AC1** When I open Issues → To do. Then Person is "Mine" (my to-dos) to begin with; I can choose Unassigned (to-dos with no owner) or, as an admin, another person. There is no "Everyone". A case type set up with no owner (formerly "Everyone") creates to-dos under Unassigned, which anyone can pick up.
- **AC2** Status offers Open, In progress and Resolved only (no "Open or in progress"); Open is chosen to begin with.

## Interface (UI)

### UI-01  Keep each month separate  \[Agreed\]

**As** anyone using the app **I want** each month's purchases, shipments and costs shown on their own, like the monthly tabs in MIT-2026 **so that** one month's stock is never mixed up with another's.

A purchase belongs to the month of its invoice date, not the date it was entered.

- **AC1** Given I open Purchases. Then the current month (Nov 2026) is shown, with a month picker for Jan–Nov 2026.
- **AC2** Given I pick October 2026. Then Purchases, Shipments and Landed cost show only October lines and October totals per company and currency, and the month stays picked as I move between those screens.
- **AC3** Given I am viewing October and enter a purchase with invoice date 05 Nov 2026. When I save. Then it is saved in November and the app shows "Saved to November 2026".
- **AC4** Given October is settled. Then October shows a "Settled" lock in the month picker.
- **AC5** Given I choose "All months". Then lines from every month show with a Month column and a subtotal per month.

### UI-02  Chart of units sent by each supplier  \[Proposed\]

**As** the UK admin **I want** a chart of how many units each supplier sends each month **so that** I can see who supplies most and spot a sudden rise or drop.

A switch at the top shows either **Units bought** (units on purchase lines, by invoice month; the default) or **Units shipped** (units in boxes, by the date each box was sent).

- **AC1** Given Nov 2026 purchases of 1,200 units from Peace, 300 from Folkbella and 25 from Alibaba. When I open the Dashboard. Then a bar chart shows one bar per supplier for Nov with those units.
- **AC2** Given Jan–Nov 2026 data. When I choose "Last 6 months". Then the chart shows units per supplier for each month Jun–Nov, one colour per supplier.
- **AC3** Given I filter company ARC and switch to Units shipped. Then the chart counts only units in ARC's boxes, by the date each box was sent.
- **AC4** Given I click Peace's Nov bar. Then Peace's Nov purchase lines open, and their units add up to the bar.
- **AC5** Given I am data entry. Then I can see the chart, because it shows units only and no money.

### UI-03  Clear, easy-to-understand layout  \[Agreed\]

**As** anyone using the app **I want** screens that are simple, consistent and labelled in plain words **so that** the India team and I can use the app without training or mistakes.

- **AC1** Given I log in as data entry. Then the home screen shows three large buttons, "New purchase", "Record receipt" and "Shipments", and no money figures.
- **AC2** Given I log in as admin. Then the home screen shows open flags, open supplier queries (LC-05) and this month's totals per currency, each one tap from its list.
- **AC3** Given any status is shown (In transit, Received, Short, Settled). Then it has both a colour and a word, never colour alone.
- **AC4** Given any form field. Then it has a plain label with its currency and an example, e.g. "Courier per unit (₹), e.g. 130", and the menu is in the same place and order on every screen.
- **AC5** Given an India team member who has not used the app before. When they are asked to enter invoice PE-131 with 3 products on a laptop. Then they finish it in under 5 minutes without help.

### UI-05  The tab you are on is highlighted  \[Built\]

**As** any user **I want** the menu to show which tab I am on **so that** I don't lose my place.

- **AC1** The menu item for the page I am on, and for pages inside it (e.g. a box under Shipments, Set reorder levels under Inventory), is shown with a dark indigo background and bold white text. Dashboard is only highlighted on the dashboard itself.
- **AC2** The same applies in the phone menu and bottom tab bar.

### UI-07  Boxes on Purchases stand apart  \[Built\]

**As** the UK admin **I want** each box on Purchases to look distinct **so that** I can see at a glance where one box (one purchase) ends and the next begins.

- **AC1** When I open Purchases (By shipment). Then each box's header (title, company, supplier, totals) sits on a shaded band with a thick coloured left edge down the whole box; boxes alternate indigo and teal, so Box 3 and the box under it differ; "Not in a shipment yet" is amber. Shaded in light and dark mode.

### UI-08  Company from a dropdown, everywhere  \[Built\]

- **AC1** Wherever a company is chosen (Products catalogue filter, filters on Purchases, Shipments and others, Reconciliation, a line's edit, a product's listings), it is a dropdown of the companies by name; nothing is typed.

### UI-09  Saving a purchase goes back to Purchases without an error  \[Built\]

**As** the India team **I want** saving a new purchase to take me back to Purchases **so that** I am not told it failed when it was saved.

On 18 Dec 2026 saving a purchase showed "NEXT_REDIRECT" in red next to Saving…; the purchase and its box were saved. The form caught the instruction to go back to Purchases (PUR-18) as if it were an error.

- **AC1** Given I save a new purchase. When it is saved. Then I am back on Purchases with it at the top, and no "NEXT_REDIRECT" is shown.
- **AC2** Given the save is refused (e.g. a missing FBA ID). Then the reason is still shown on the form.

### SUP-15  Suppliers by region on a world map  \[Built\]

- **AC1** Suppliers shows a world map with India, China and the UK coloured and the number of suppliers on each.
- **AC2** Under it, a card per region (India, China, UK, any other country, and "Country not set"): suppliers, purchase lines and types.
- **AC3** Clicking a country or a card shows only its suppliers; "Show every country" clears it.

### UI-06  Menu order  \[Built\]

**As** the UK admin **I want** the tabs I use most at the top of the menu **so that** I get to them quickly.

- **AC1** The menu runs **Dashboard, Sales, Products catalogue, Shipments**, then Product margins, Operating costs, Purchases, Inventory, Returns, Daily dispatch, Suppliers, Issues, Refunds & losses, Reconciliation, Audit log, Admin (the rest in their previous order). On a phone the bottom bar shows the first five.
- **AC2** Who sees each tab is unchanged. (Changes MRG-10: Product margins is no longer second; and SUP-13: Suppliers no longer sits right after Products catalogue.)

### UI-04  Daily FX rate on the dashboard  \[Proposed\]

**As** the UK admin and the India team **I want** today's £ to ₹ exchange rate shown on the dashboard **so that** we can see how the rate is moving before we price stock or pay suppliers.

The daily rate is for information only. Landed cost and reconciliation keep using the monthly Wise rate (LC-03). It comes from a free published source, such as the European Central Bank's daily reference rates, so it adds no cost (NFR-05).

- **AC1** Given I open the dashboard on 25 Nov 2026. Then it shows today's rate as "£1 = ₹X", with the source and the time it was last updated.
- **AC2** Given November's Wise rate is ₹123.96 per £ (LC-03). Then the dashboard shows today's rate next to it, with the difference in ₹ and %.
- **AC3** Given the source has not published today's rate (e.g. a weekend). Then the last published rate shows, labelled with its date, e.g. "Rate from 21 Nov 2026".
- **AC4** Given I click the rate. Then a chart of the last 30 days' daily rates opens.
- **AC5** Given today's rate changes. Then no balance or payment changes, and no purchase already saved changes its cost: each purchase keeps the rate it was saved with.

**Changed 25 Nov 2026:** the daily rate is no longer for information only. Purchases with an invoice date from 25 Nov 2026 are converted at the ECB daily rate of their invoice date (on weekends and holidays, the last rate published before it), saved on the purchase. Earlier purchases keep the monthly Wise rate (LC-03). AC5 reworded to match.

## Non-functional requirements

These apply to every screen and are checked on each release.

| ID | Requirement | How it is checked |
| --- | --- | --- |
| NFR-01 | Desktop-first: every screen works on a laptop or desktop at 1366×768 or larger with no sideways scrolling; phones are not supported | Test in Chrome and Edge on a laptop at 1366×768 |
| NFR-02 | Access rules are enforced by the database, not only the screens | Database tests run as each role |
| NFR-03 | Every change to purchases, shipments, payments and products is logged with who, when and why | Change history on each line |
| NFR-04 | ₹ and £ are never added together; every amount carries its currency | Totals shown per currency |
| NFR-05 | Hosting stays under £40 a month for up to 10 users (Supabase Pro $25 + Vercel Pro $20, about £35) | Monthly Supabase and Vercel invoices. Vercel Pro is needed because the free Hobby plan is for non-commercial use only |
| NFR-06 | Daily backup of the database | Supabase Pro daily backups (kept 7 days) |
| NFR-07 | Fast: every page opens in under 1 second (its frame and a loading outline at once, figures filling in straight after), and searching, filtering and saving respond in under 1 second, on the India team's laptops and office internet | Timed on the India team's laptops before each release; any slower page is fixed before release |
| NFR-08 | No passwords or secret keys in the spreadsheet, repo or chat | Review before each import |
| NFR-09 | Responsive: anything taking over half a second shows a loading sign, the screen never freezes, and long lists (e.g. all 1,245 purchase lines for Jan–Nov 2026) open and scroll smoothly | Tested with the full imported data on a laptop before each release |
| NFR-10 | Dashboard in under 1 second: the top (title, clocks, quote, ticker) at once, the figures in one round of reading straight after; the login checked without an extra trip where possible; the daily checks don't hold the page up | Tests check the reading rounds; timed on the live site after release |
| NFR-11 | Faster pages from India: the sign-in check in front of each page no longer asks Supabase while the login is good; a page opened in the last 30 seconds opens from memory | Tests check the sign-in check and the setting; timed from India on the live site after release |

## Backlog: future requirements

Ideas not yet written as full requirements. Move one into Requirements (with an ID and ACs) when it is ready to be agreed.

| Idea | Why it matters | Rough size |
| --- | --- | --- |
| Stock on hand per product and company, from purchases minus sales | Know what to reorder | Large |
| Amazon, eBay, Shopify and OnBuy sales sync | Margin per product using landed cost | Large |
| Reorder suggestions from sales speed and days of cover | Avoid stock-outs | Medium |
| Open claims list for Amazon case IDs (part of SHP-05) | Chase lost-unit reimbursements | Small |
| Duplicate-product cleanup screen: merge two products into one | 280 imported products, some near-duplicates | Medium |
| Supplier statement upload and auto-match to payments | Faster month-end | Medium |
| Forgot-password email link | Users reset without admin help | Small |
| WhatsApp or email alert for critical flags | Act the same day | Small |
| Live courier tracking events through a paid tracking service (was SHP-07) | See parcel movement without opening the courier's site | Medium |

## Open questions and decisions

### Open questions

- [ ] None open: all answered by 22 Nov 2026 (see Decisions made).

### Decisions made

| Date | Decision |
| --- | --- |
| 21 Nov 2026 | Each company pays its own supplier invoices from its own bank account; reconciliation is per company, with a supplier total |
| 21 Nov 2026 | Credit notes may apply to all companies (e.g. Nov ₹6,786) |
| 21 Nov 2026 | Same FNSKU or product under several companies is normal |
| 21 Nov 2026 | Oct "Closing" payments (Caemora ₹889,481, YouDent ₹207,411) were paid |
| 21 Nov 2026 | Landed cost per unit bought; £ at each month's actual Wise rate; price-change flag at 5% |
| 21 Nov 2026 | India team cannot see payments or reconciliation |
| 21 Nov 2026 | Receipts can be recorded after a month is settled; money fields stay locked |
| 21 Nov 2026 | Only the admin creates products (PRD-07); PRD-03 changed to match. Marked "maybe": revisit if it slows the India team down |
| 21 Nov 2026 | Payments are linked to invoices through opening and closing payments per company, supplier and month (REC-06) |
| 21 Nov 2026 | Anyone with access to a company's Seller Central account can authorise the app for it (SHP-06) |
| 21 Nov 2026 | Couriers to track first: DPD, Parcelforce and Royal Mail (SHP-07) |
| 22 Nov 2026 | Host on Supabase Pro ($25) and Vercel Pro ($20): about £35 a month, limit £40 (NFR-05) |
| 22 Nov 2026 | The app is desktop-first; phones are not supported (NFR-01). PRD-06 barcode scanning dropped |
| 22 Nov 2026 | A purchase belongs to the month of its invoice date (UI-01) |
| 22 Nov 2026 | Supplier chart shows units bought or units shipped, with a switch (UI-02) |
| 22 Nov 2026 | No paid tracking service: SHP-07 is a link to the courier's own tracking page; live tracking moved to Backlog |
| 22 Nov 2026 | "Clayton" and "Alroy" are personal accounts; payments from them are tracked as owed back (REC-07) |
| 22 Nov 2026 | Data entry can see landed cost, but not payments or reconciliation (ACC-01 changed) |
| 22 Nov 2026 | The Oct–Nov per-company balances that looked swapped (Al Store ₹257,001 paid, ARC ₹1,004,027 owed) were an error or work in progress in the sheet, not a requirement |
| 22 Nov 2026 | Jan–Oct 2026 are ready to settle (REC-04) |
| 25 Nov 2026 | Daily FX rate shown on the dashboard for information only; costs and balances keep the monthly Wise rate (UI-04) |
| 25 Nov 2026 | Speed targets set: pages under 2 seconds, actions under 1 second (NFR-07, NFR-09) |
| 4 Dec 2026 | RET-06/07: removal orders modelled as Amazon does (order → products → parcels; disposal/liquidation); customer refunds recorded; removal fees later |
| 4 Dec 2026 | PRD-10: catalogue-only product choice; CAE IDs for every product (existing margin IDs kept); creating a product shows a notice |
| 4 Dec 2026 | RET-01..05: Returns section replaces the returns workbook; the existing Losses register is extended (LOS-05..07), not duplicated; everyone (admins and the India team) records losses; GS = Goasales, OB = Caemora Ltd |
| 6 Dec 2026 | SUP-12 suppliers in the app; SHP-09 box deletion approved by the super admin |
| 7 Dec 2026 | SUP-13 supplier catalogue: own menu tab, supplier IDs, manufacturer and courier types, details, paperwork, supplier page linked to New purchase |
| 8 Dec 2026 | PRD-11/12 Products catalogue and price-change approval; PAY-01..04 payments linked to invoices (opening/closing for Peace), checks before paying (inform only); FX-01/02 rate-drop alert at 2% |
| 9 Dec 2026 | SUP-14 Supplier checks as a tab inside Suppliers; DSH-10 quote of the day (fixed list in the app) |
| 11 Dec 2026 | UI-07 Boxes on Purchases: shaded header and coloured edge, alternating indigo/teal |
| 12 Dec 2026 | SHP-15 Live tracking of a box's UK tracking number through 17TRACK (all common UK carriers), every 4 hours until delivered |
| 15 Dec 2026 | PRD-19 each catalogue product opens its own page to edit details, listings, other SKUs and agreed cost; MRG-28 fix: an edited margin line keeps its ASIN, FNSKU and name |
| 15 Dec 2026 | PRD-20 the Listings column taken off Products catalogue (Clayton doesn't need it there); listings and other SKUs are seen and edited on the product's page; the Company filter still works |
| 15 Dec 2026 | SHP-15 AC2 changed: the tracking job runs once a day (06:10 UTC) instead of every 4 hours, because Vercel's Hobby plan refuses to deploy a job that runs more often (the deploys of #68 and #69 failed); opening Shipments or a box refreshes boxes not checked for 4 hours |
| 15 Dec 2026 | MRG-29 catalogue products without a margin line listed at the bottom of Product margins; MRG-30 red Cancel on Check a margin; PRD-21 Parent chosen from a list or + New parent, checked against the existing parents (changes PRD-18) |
| 16 Dec 2026 | PRD-22 product variants (packs) kept under the single product; PUR-12..18 Purchases shows FNSKU/ASIN/SKU and supplier (changeable), destination FBA/FBM, date sent and weight optional, tracking optional but a to-do, products only from the catalogue with cost locked, + Add another product, stays on Purchases after saving; PAY-09 paise and pence never rounded off |
| 17 Dec 2026 | DSH-14 "This month" added to every chart's period switch (Dashboard and Daily dispatch chart, Sales, Operating costs) |
| 17 Dec 2026 | NFR-11 pages faster from India: no Supabase trip in the sign-in check while the login is good; pages opened in the last 30 seconds open from memory |
| 17 Dec 2026 | AGD-01..AGD-04 Agenda tab for the Caemora Group core meeting: everyone adds their topics with the time needed; next meeting one month after the last unless an admin changes the date |
| 18 Dec 2026 | AGD-05..AGD-08 meeting notes and action items kept for each meeting; open actions on the Agenda tab; admins record an earlier meeting |
| 19 Dec 2026 | AGD-09 "I can't make it" on the Agenda, with when it was marked; less than 24 hours before the start is late notice |
| 23 Dec 2026 | PAY-12 one payment that paid several boxes shown as one on Reconciliation (band, lines to each box, the sum) and on each box's page; MRG-31 full breakdown on Check a margin, every % with what it is of and the £; AGD-10 Agenda tab made simple (start, end, attending, running order, minutes per person) |
| 24 Dec 2026 | PRD-29 product cost and courier locked once entered (super admin changes; others request with a reason); UI-08 company dropdown everywhere; PUR-20 month totals on Purchases; REC-13..REC-15 month at a glance, ₹/£ chart and paid from each company on Reconciliation; SUP-15 suppliers on a world map; AGD-11 agenda as a paper document with confirmed attendance; AGD-12 past meetings as minutes |
| 24 Dec 2026 | SAL-04..SAL-07 VAT tab under Sales: VAT by quarter from the sales entered (Flat Rate: rate × sales incl. VAT), key deadlines (one month and 7 days after each quarter), VAT recorded as paid, quarters per company, registration watch (£90,000 / £230,000) |
| 24 Dec 2026 | FX-03 the month's Wise rate as "£1 = ₹…" with where it comes from, called out when more than 10% from the ECB rate with the payment that doesn't fit, and kept up to date as payments change; PAY-13 a rupee payment more than 10% from the ECB rate is refused |
| 18 Dec 2026 | SHP-06 built for Caemora first: FBA box status and units received from Amazon Seller Central; receipt filled in when Amazon closes the shipment; units checked against Amazon; Manual for companies not connected (ARC, Goenche later, each with its own account). Company list corrected to CMR, ARC, GOE; AC1 is "within an hour when someone looks, daily otherwise" because of Vercel's once-a-day jobs |
| 18 Dec 2026 | SHP-17 the Amazon shipment ID can be added on a box's page when it is missing (it could only be typed when the box was made); once entered only the super admin can change it (Clayton, same day) |
| 19 Dec 2026 | PUR-21 variants found and bought on New purchase (replaces PRD-25); PUR-22 price and courier typed on New purchase, a figure that isn't the catalogue's needs a reason and is flagged "Not as agreed in the catalogue" (a saved line stays locked, PUR-19); PUR-23 a product added goes on top; PUR-24 every problem shown at once; PUR-25 ✎ Edit on every purchase line and raising Sent on a box raises its purchase |
| 18 Dec 2026 | UI-09 saving a purchase no longer shows "NEXT_REDIRECT"; SHP-06 after first use: background checks of Amazon wait their turn (2 minutes, 10 after a refusal; Check Amazon now always asks), Amazon's sign-in is reused for 50 minutes, a busy answer is retried as Amazon asks, and Amazon's own words are shown when it refuses |
| 22 Dec 2026 | SHP-16 Shipments ordered by purchase date (newest first) with the purchase date and time on each card, instead of the date sent |
| 22 Dec 2026 | PAY-10 change a payment (amount, details) and the boxes it paid; PAY-11 a paid box shows how it was paid (method, transaction number, date, the whole payment) on the box, Reconciliation and Purchases |
| 21 Dec 2026 | PRD-28 lines and arrows from a parent to its variants (Products catalogue and the parent's page) |
| 21 Dec 2026 | PRD-27 variants highlighted in amber wherever they are shown (catalogue, product pages, Inventory, count sheet, reorder list, searches, product picker) |
| 21 Dec 2026 | PRD-23..PRD-26 product categories (41, super admin adds more); variants keep the parent's CAE ID with a letter (CAE-00001-A …), never changed or reused; purchases of the parent only; catalogue grouped by parent with expand/collapse; PRD-22 packs became lettered variants |
| 20 Dec 2026 | PUR-19 price and courier per unit locked in the database too, shown with a lock on New purchase; INV-13 Inventory page made easy to read (tiles, clear stock, last count date/time/who, Reorder at) |
| 11 Dec 2026 | PUR-11 / SHP-14 Supplier named on each box on Purchases, and a Supplier card with the details on the box |
| 11 Dec 2026 | MRG-27 Check a margin as coloured buttons; Create product in catalogue always on the check (asks to confirm below the ROI target) |
| 11 Dec 2026 | MRG-26 Check a margin: a new product's margin is checked without saving; it is added to the catalogue (with its margin line) only once a platform reaches the ROI target |
| 11 Dec 2026 | UI-06 menu order: Dashboard, Sales, Products catalogue, Shipments, then the rest |
| 11 Dec 2026 | DSH-13 Wise logo beside the Wise rate on the dashboard |
| 11 Dec 2026 | DSH-12 flags on the UK and India clocks; NFR-10 dashboard in under a second (one round of reading, top drawn at once) |
| 11 Dec 2026 | DSH-11 new logos in the dashboard ticker (Goenche, ARC UK G, Amazon, eBay, OnBuy) and Goasales, Gentech, Al Store added |
| 13 Dec 2026 | DSP-06 daily dispatch entered per company (the day's total is their sum); DSP-07 the dispatch chart for all companies or one |
| 12 Dec 2026 | SHP-13 box cost breakdown (product cost and courier per product, per unit and in total); UI-05 the current tab highlighted in the menu |
| 12 Dec 2026 | INV-12 Inventory shows Reorder (urgent) first, then not counted, then oldest count |
| 12 Dec 2026 | INV-10 reorder levels set on their own page from a Set reorder levels button on Inventory (boxes on every row were misleading); INV-11 Inventory lists the oldest count first so it gets recounted |
| 12 Dec 2026 | LC-06: the Landed cost tab, its page and export are removed (no longer needed); landed cost stays inside Product margins and Refunds & losses |
| 12 Dec 2026 | PRD-18 parents already in the catalogue suggested as you type on a new product; INV-09 CAE ID beside each product in Inventory, the count sheet and the reorder list |
| 12 Dec 2026 | The CAE ID (CID) is every product's identifier: data brought in (sheets, purchases, shipments) is matched on it, and every new product gets the next one. PRD-15..17 search as you type, cost and courier per unit required, other SKUs; MRG-24/25 profit £ and product picked as you type; SHP-10..12 one box name a month across companies, Closed, Shipments opens on All; PAY-08 paid green / left red; PUR-10 old purchases, boxes and payments deleted (backups kept); FLG-06 Issues mine first, Unassigned, three statuses |
| 12 Dec 2026 | PRD-14 Products catalogue = the GOEN-PMS sheet (46 products, 47 listings, Amazon margin lines); products not on it switched off, not deleted (purchases, boxes and payments use them); margin lines not on it removed with a backup; CIDs written CAE-00001, new ones from CAE-00047 |
| 12 Dec 2026 | PUR-09 New purchase is a box (number filled in, date sent required, opens the box with Pay this box); PAY-07 one way to pay: tick unpaid boxes on Pay supplier (replaces PAY-02 opening/closing); REC-12 no payment form on Reconciliation |
| 11 Dec 2026 | REC-11 Reconciliation from the month's boxes (replaces REC-09/REC-10): left to pay per box, ₹ and £ columns apart, payments taken off the month's boxes oldest first, Match to boxes |
| 11 Dec 2026 | REC-10 simpler Reconciliation: balance due first, all companies owing listed so the total adds up, ₹ and £ apart, bought this month by box, on-account money called out |
| 10 Dec 2026 | REC-08 Reconciliation filtered by company, with the boxes sent that month; REC-09 balance due before and after each payment |
| 9 Dec 2026 | PAY-05 pay by box (box value = goods + courier; payments linked to each product's share in a box); PAY-06 payment methods list; PUR-08 goods and courier per product on Purchases |
| 6 Dec 2026 | DSH-09 (changes DSH-04 AC3): the dashboard's 12 months are the Sales tab's complete months; SUP-01..04 Supplier checks for the Indian supplier's courier charges |
| 5 Dec 2026 | LOS-05..07 (the brief's LOS-01..03, renumbered as those IDs were taken): Losses renamed Refunds & losses; reason, source, landed-cost value in £ and ₹, reimbursements, net; shortage outcomes create losses |
| 1 Dec 2026 | FLG-05: one Issues tab instead of Flags and Cases; opens on To do; admins can assign any warning as a to-do |
| 1 Dec 2026 | INV-08, OPX-04, AUD-05: product owner and "Contact for reorder"; operating costs in £ and ₹ with a monthly chart; names instead of emails in the audit log |
| 1 Dec 2026 | OPX-01..03: Operating costs for admins and the super admin; ₹ at the daily rate of the date paid; each cost tied to a company; copy last month; % of sales from the Sales tab |
| 30 Nov 2026 | INV-07, DSP-05, FLG-04: per-row Save on counts (one visit = one count); custom dispatch period; related cases resolved together with one reference, no status buttons (Reopen kept) |
| 29 Nov 2026 | SAL-01..03: Sales tab; super admin enters sales for all seven companies; Caemora Group = all seven, separate from Caemora Ltd; periods, comparisons with the period before and last year, line chart, calendar-year totals (changes DSH-04: admins no longer enter sales) |
| 29 Nov 2026 | DSP-04: units dispatched alongside merchant fulfilled orders (required, never fewer than orders); chart period switch (30 days, last calendar month, 3/6/12 months, weekly for 6 and 12) with totals compared with the period before; "MFN" renamed "Merchant fulfilled orders" |
| 29 Nov 2026 | ROLE-01: a super admin (Clayton, the only one) above admin. Only the super admin activates logins, changes any role or name, and overrides the monthly ₹/£ rate; admins keep everything else and see the users and rates read-only (changes ACC-01) |
| 29 Nov 2026 | NFR-07 tightened: pages open within 1 second. The app's server moved to London next to the database; the dashboard reads everything at once; the daily checks run once a day instead of on every open |
| 25 Nov 2026 | Daily rate (UI-04) converts purchases invoiced from 25 Nov 2026, at the ECB rate of the invoice date (last published on weekends), saved on each purchase; earlier purchases keep the monthly Wise rate (LC-03). The dashboard compares it with the current month's Wise rate only |
| 25 Nov 2026 | PUR-06: receipts per box for split lines; UK/FBM boxes may mix companies; "30 of 50 shipped"; box contents change only while In transit |

## Glossary

| Term | Meaning |
| --- | --- |
| FNSKU | Amazon's label code for a product in one seller account (X00…) |
| ASIN | Amazon's product code, the same across sellers (B0…) |
| FBA / FBM | Fulfilled by Amazon / by the merchant |
| Landed cost | Product price + courier, per unit |
| Rate card | The agreed courier charge per unit for a product |
| Settled month | A month that is paid and checked; its money can no longer be changed by data entry |
| Flag | An automatic warning about a possible mistake |
| AC | Acceptance criterion: a Given / When / Then check that proves a requirement works |
| Opening payment | A rough amount the supplier asks for per company at the start of a month, before final invoices (not the same as the opening balance carried in from last month) |
| Closing payment | The remaining amount per company paid at month end: invoices minus credit notes minus the opening payment |
