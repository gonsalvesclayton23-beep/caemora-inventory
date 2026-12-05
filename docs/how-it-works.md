# How CIMS works

CIMS (Caemora Inventory Management System) replaced the MIT-2026.xlsx tracker. This guide explains, in plain English, what the app does, the rules it follows and why. It is updated with every change.

- What the app must do, with acceptance criteria: [requirements.md](requirements.md)
- Setting up and developing: [README](../README.md)

Last updated: 28 Nov 2026 (DSH-06, India and China charts).

---

## 1. The business in one paragraph

Clayton's companies buy stock in India, mostly from **Peace Enterprises** (in ₹), and some in the UK and China (Folkbella, Alibaba, in £). The stock is packed into **boxes (shipments)**. Most go to an **Amazon warehouse** (FBA shipment IDs such as `FBA15MRYZWHR`); some go **Home (UK)** for eBay and other merchant-fulfilled sales. Each company pays the supplier for the stock sent to it, from its own bank account. The app tracks what was bought, what was shipped and received, what it cost landed in ₹ and £, what each company owes, and the margin on each product on each sales platform.

## 2. Companies

Codes never change; names and VAT do (admin only, every change logged).

| Code | Name | Default VAT |
|---|---|---|
| CMR | Caemora Ltd | 7.5% Flat Rate VAT |
| ARC | ARC UK G Ltd | 7.5% Flat Rate VAT |
| YD | Youdent Ltd | 0% |
| GOE | Goenche Ltd | 0% |
| GOA | Goasales | 0% |
| GEN | Gentech (sole trader eBay store) | 0% |
| ALS | Al Store | 0% |

Lists always follow this order. Selling one product through several companies' accounts is normal: a product has one listing (FNSKU) per company.

## 3. Who can do what

| | Super admin (Clayton) | Admin (UK) | India team (data entry) | Viewer (e.g. accountant) | Dispatch team |
|---|:-:|:-:|:-:|:-:|:-:|
| Purchases, shipments, products | edit | edit | edit (open months only) | read | |
| Received / defective counts | edit, any time | edit, any time | edit, any time (settled months too) | read | |
| Payments, credit notes, reconciliation | edit | edit | **hidden** | read | |
| Settle / reopen a month | ✓ | ✓ | | | |
| Product margins and their fees | edit | edit | read | read | |
| Cases | all; reassign; set the rules | all; reassign; set the rules | **only their own, never payment cases** | read all | |
| Audit log | ✓ | ✓ | | | |
| Activate logins, change roles and names | ✓ | see only | | | |
| Override the monthly ₹/£ rate | ✓ | see only | | | |
| Admin page (settings, VAT, case rules, count and dispatch days) | ✓ | ✓ | | | |
| Sales | enter | see | see | see | see |
| Returns and removals | edit | edit | edit | read | read |
| Refunds & losses (and reimbursements) | edit | edit | edit | read | read |
| Operating costs (salaries, rent, …) | enter | enter | **hidden** | **hidden** | **hidden** |
| Daily dispatch figure | edit | edit | edit | read | **edit; the only screen besides the Dashboard** |
| Supplier checks (courier per kg, courier by product, courier invoices against charged) | ✓ | ✓ | **hidden** | **hidden** | **hidden** |
| Suppliers: add | ✓ | ✓ | ✓ | see | |
| Suppliers: edit, switch off | ✓ | ✓ | | | |
| Delete a box | **approves** (or deletes in one step) | asks | asks | | |
| Box weight, courier invoice upload, reason for a higher courier or price | ✓ | ✓ | ✓ | read | |

There is exactly **one super admin** (Clayton, ROLE-01): everything an admin can do, plus the only one who activates logins, changes any role or name, and overrides the monthly ₹/£ rate. The super admin can't be demoted or deactivated in the app (only directly in Supabase). New logins start **inactive**: the super admin sets the role and ticks Active. A **Dispatch** login (DSP-01) sees only the Dashboard, Daily dispatch, Sales, Returns and Refunds & losses (the last two read only); any other page sends it back to the Dashboard. All of these rules are enforced **in the database** (row-level security and triggers), so they hold whatever screen or script touches the data.

## 4. The screens (menu order: Dashboard, Product margins, then the rest)

| Screen | What it is for |
|---|---|
| **Dashboard** | A moving ticker of the four companies and the platforms we sell on (Caemora and YouDent logos, Goenche Ltd and ARC UK G Ltd names; then Amazon, eBay, Shopify, Etsy, OnBuy and TikTok: eBay/Shopify/Etsy/TikTok marks from Simple Icons (CC0), Amazon and OnBuy as names until logo files are supplied; pauses on hover, still if the device has motion turned off), today's £→₹ rate (with 30-day history and this month's Wise rate), then straight after it **sales for the last 12 months** for Caemora Ltd, ARC UK G Ltd, Youdent Ltd and Goenche Ltd (see §6a), this month's spend per company (₹ and £ apart), **India (₹) and China (£) charts** (DSH-06: one chart each with three bars a month: units ordered on the left scale, average price and courier per unit on the right scale; hover for the figures; monthly table underneath), open and critical flag counts, shipments in transit, and a **chart of merchant fulfilled orders and units dispatched**, with a period switch and totals (DSP-02/DSP-04, see §6d). (The "Balance owed to suppliers" and "Open flags by type" sections were removed on 27 Nov 2026: balances are on Reconciliation, flags on Flags.) |
| **Sales** | Caemora Group and each company's monthly sales: period switch, comparisons, line chart, yearly totals; entered by the super admin (see §6a) |
| **Operating costs** | Salaries per colleague and every other running cost; totals, % of sales, chart, breakdowns (admins and the super admin only; see §6e) |
| **Purchases** | All purchase lines for a month, **grouped by shipment** (PUR-07): each shipment's header shows its ID, company, destination, status, products, units, ₹ and £ totals and what was received; its products are listed underneath. Lines not yet in a box are under "Not in a shipment yet". A switch shows the old plain list. Each invoice number shows 📎 to open its file, or **no file** (INV-F1). On a line, **Attach invoice** uploads the file. Filters: month, company, search. CSV export (one row per line). "+ New purchase" enters one invoice |
| **Shipments** | Boxes in transit and received. On a box: destination, status, tracking, and per product **sent / received / defective / short**, who counted it and when, the count history, and the shortage follow-up |
| **Products** | Product master and the agreed courier rate card (admin edits) |
| **Issues** | Flags and cases together (FLG-05): **To do** (opens first: everything with an owner and a due date) and **All warnings** (every automatic warning). See §7 and §8 |
| **Inventory** | Home stock at 2 Copperfield Crescent per product, weekly counts, reorder levels, reorder list and shared reorder cases (see §6c) |
| **Returns** | Customer returns and Amazon removal orders: received, split by condition, an action for each item; To send to FBA; Return reasons; Settings (admin). See §6f |
| **Daily dispatch** | The day's total merchant fulfilled orders and the units in them, entered by the dispatch team once the labels are taken (see §6d) |
| **Refunds & losses** | Every loss (box shortages, returns, Amazon removals, manual) with its source, value at landed cost (£ and ₹), reimbursements and net; summary per company and reason; monthly report and CSV (see §6b) |
| **Reconciliation** | Per supplier, company and month: opening, purchases, credit notes, payments, closing; settle or reopen a month (admin, viewer) |
| **Landed cost** | ₹ and £ per unit by product, company and month; per unit received (admin, viewer) |
| **Supplier checks** | Admins only. Courier per kg per box and per month, courier per unit by product (what went up and stayed up, extra paid), courier invoices against what was charged (see §6g) |
| **Product margins** | One line per product, compared across Amazon, eBay, Shopify, OnBuy and Etsy (see §10) |
| **Audit log** | Who changed what and when, plus sign-ins (admin only, see §11) |
| **Enter sales** (super admin; from the Sales tab) | Type each company's monthly sales (see §6a) |
| **Admin** | Users and roles (super admin changes them; admins see them), company VAT, dispatch days, case rules, flag thresholds, monthly ₹/£ overrides, mark old flags as seen |

## 5. Purchases and shipments

- **A purchase line** = one product on one invoice: company, supplier, quantity, unit price, courier per unit, currency (₹ or £), invoice number and **invoice date** (required for new purchases; the line's month follows the invoice date).
- **Boxes (PUR-06).** Lines are put into boxes. A line can be split over several boxes ("30 of 50"). An Amazon (FBA) box holds one company's stock; Home boxes may mix companies. A box's contents can change only while it is **In transit**.
- **Destination (SHP-08).** Each box is **Amazon warehouse** (it has an FBA… ID) or **Home (UK)**. Only an admin can change it.
- **Receiving (SHP-08).** "**Received**" = every unit that arrived, damaged ones included. **Short = sent − received.** **Defective** is entered separately. Admins and the India team can enter or correct counts at any time, including for settled months; each count records who and when, and every change is kept in the box's count history. Entering more than was sent is refused (over-delivery is not handled yet).
- **Purchases tab (PUR-07).** Shows each month grouped by shipment, newest first. A split line appears under each box with that box's units and share of the value. A shipment's lines from other months are not mixed in; its header says, for example, "+3 lines in Oct 2026". A box in transit shows no received count. Each shipment ends with a **total row** (PUR-07 AC7): total units, goods (price × units), courier paid (courier × units) and the total, one row per currency.
- **Suppliers (SUP-12).** **Purchases → Suppliers** lists every supplier: name, type (Supplier, Indian partner, Alibaba seller, Other), country, ₹ or £, other names it appears under on invoices, how many purchase lines it has, and whether it is active. Admins and the India team **add** suppliers there, or straight from New purchase with **+ New supplier** next to the supplier list (the new one is then chosen). A name that matches an existing supplier or one of its other names, ignoring case, spaces and punctuation, is refused ("Already created: …"). Only admins **edit** a supplier or **switch it off** (it then no longer appears on New purchase); a supplier is never deleted, because its purchases keep it. Every change is in the Audit log.
- **Deleting a box (SHP-09).** A box is never deleted straight away. Anyone who edits (admins and the India team) clicks **Delete box…** on the box, gives a reason and **asks to delete**; the super admin gets it as a **to-do** (Issues → To do) and sees the box marked **Deletion requested** on Shipments with the reason. The super admin **approves** (the box is deleted; its purchase lines stay, no longer in a box; the box and its contents are kept on the request and in the Audit log) or **rejects** it (the box stays; the note is kept). The person who asked, or an admin, can **withdraw** the request while it waits. The super admin's own deletion happens in one step, still with a reason. The database refuses any other deletion. One exception: when New purchase creates a box and the lines then fail to save, that empty box is removed at once.

## 6. Money

- Every amount carries its currency. **₹ and £ are never added together**; totals are shown side by side.
- **Monthly rate:** ₹ per £ for each month comes from that month's Wise payments; an admin can override a month.
- **Daily rate (UI-04):** the European Central Bank rate is fetched once a day (about 15:30 UK time) by a Vercel scheduled job. It needs `CRON_SECRET` and `SUPABASE_SERVICE_ROLE_KEY` (the Supabase **secret** key) in Vercel. Purchases with an invoice date from 25 Nov 2026 lock that day's rate on the line; older lines keep the monthly rate.
- **Landed cost** = (unit price + courier per unit), converted with the line's rate.
- **Reconciliation** is per supplier × company × month: opening (previous closing) + purchases − credit notes − payments = closing balance due. Credit notes with no company count only in the overall supplier balance. Each payment records which company's account paid it.
- **Settled months are locked.** The India team cannot change them. An admin can, with a reason, which raises a critical flag. Receiving (counts, status, tracking, notes, destination) stays open after settling. Prices, quantities bought and companies stay locked.

## 6a. Sales (DSH-04, SAL-01..SAL-03)

- The app is not connected to Amazon or eBay yet, so **sales are typed in by the super admin** (only) on **Sales → Enter sales**: one figure per company per month, **in £ including VAT, across Amazon, eBay and every other platform** that company sells on, for **all seven companies**: Caemora Ltd, ARC UK G Ltd, Youdent Ltd, Goenche Ltd, Goasales, Gentech and Al Store. The grid shows the last 24 months; an earlier calendar year can be picked above it. A box left empty means "not entered yet" (not £0). Every change is in the Audit log.
- **Caemora Group** = all seven companies added together for each month (e.g. 7 × £1,000 = £7,000). It is **not** the same as Caemora Ltd, which is one of the seven. A month where some companies aren't entered shows the total so far, marked "5 of 7 entered", so it never looks complete when it isn't.
- The **Sales** tab (everyone, Dispatch logins too):
  - **Period switch:** Last month (previous calendar month), Last 3, 6 and 12 months (complete months, ending last month), This year (January to this month), Last year (January to December), All. The last choice is remembered on that device.
  - **Caemora Group** on top, then a tile per company: the period's total, the change on the **period before** (the same number of months just before) and on the **same months last year**. Where those two would be the same (12 months, this year, last year) only last year is shown.
  - **Line chart:** the Caemora Group line always (dark), the same months last year as a dashed Group line, and any companies ticked, each in its own fixed colour. A ringed dot marks a month where not every company is entered. "Show the figures" lists every month.
  - **Yearly totals** (January to December) for the Group and each company; the current year is "so far".
- The **Dashboard** shows a **Caemora Group** tile on top, then the four company tiles (Caemora Ltd, ARC UK G Ltd, Youdent Ltd, Goenche Ltd): the total for the **12 complete months ending last month**, exactly the months of Sales → Last 12 months, so the two totals always match (DSH-09, 6 Dec 2026; before that the dashboard counted the current month and the 11 before, so it disagreed with Sales), how many months are not entered yet, and a small chart per month (hover for the figure). A **Line / Bars** switch above the tiles changes all of them at once (Line to begin with; remembered on that device); a month not entered is a gap in the line (DSH-08).
- Automatic sales from Amazon and eBay is for later; it would fill the same figures.

## 6c. Inventory at 2 Copperfield Crescent (INV-01..INV-06)

- The **Inventory** tab lists every stock product from the existing product list (packaging and stationery left out), with its stock at home, last count (date and who), reorder level and status: **OK**, **Reorder** (red), **On order** or **Not counted**. New products appear straight away as "Not counted yet". Amazon warehouse stock is not here (it is in Seller Central).
- **Stock changes two ways only.** A received **Home (UK)** box adds its good units (received − defective), and corrections to its counts add or take away the difference; Amazon (FBA) boxes never change home stock. A **count** replaces the figure. Sales, losses and purchases do not change it: the weekly count corrects it. A count replaces everything saved before it; deliveries saved after it add on, shown as "130 (counted 100 on 29 Nov 2026, +30 received since)". Home boxes received before 29 Nov 2026 were not added: stock starts from the first count.
- **New count**: a sheet with every product and an empty box; the date can change, "Counted by" is whoever is signed in. Each product has its own **Save** (or press Enter in its box), and **Save all** at the top and bottom saves every figure typed (INV-07). Everything saved from one visit to the sheet is **one count**; saving a product again in that count replaces its figure (the old one is kept in its history), unless a delivery changed its stock in between, when it is a fresh figure. Opening the sheet again later starts a new count. Only products with a figure are in the count; the rest keep their stock ("Not in this count"). Each count shows the difference from what was expected (e.g. "−5 against expected"). A saved count can be corrected; old and new, who and when are kept. Admins and the India team count; viewers read.
- **Reorder levels and quantities** are set per product by an admin (on the product's inventory page). At or below its level a product is **Reorder**; with no level it never is. It then raises a **"Reorder needed: …, stock 180, order 300"** case for **everyone** (every admin and India team member sees it in My cases). When one person marks it **Ordered** (supplier reference and date), it shows **On order** with who ordered it, and the case closes for everyone. When stock goes back above the level it returns to OK and leaves the list. The **Reorder list** shows stock, level, quantity to order, last count, last supplier and price, and exports to CSV for a supplier.
- **Weekly count**: due on the count day (Admin → Inventory; Sunday to begin with). A count in the 7 days up to it covers it. The screen shows "Count due today", the next due date, or the overdue message; the day after a missed count day a **"Stock count overdue: due Sunday 29 Nov 2026"** flag is raised (by the daily job, or by the first page opened that day), and it clears when a count is saved.
- **Product owner and Action (INV-08):** each product can have an **owner**, the person to contact to reorder it, chosen by an admin from the colleagues list (Operating costs → Colleagues; anyone in the company). Inventory and the Reorder list have an **Action** column everyone can see: **Contact for reorder: Priya** when it is Reorder, **No product owner set** (amber) if nobody is chosen, or **Ordered by Raj, 28 Nov 2026 (ref …)** when on order; blank otherwise. The reorder case names the contact too, and the Reorder list CSV has the action. Only the owner's name is shown, never the colleagues list or pay.
- Every count, delivery, correction and setting change is kept with who and when (product history, and the Audit log).

## 6d. Daily dispatch (DSP-01..DSP-04)

- Two figures a day: the **merchant fulfilled orders dispatched** (orders we pack and post ourselves, not Amazon FBA) and the **units** in them, for all accounts and platforms together. Both are required. Units can never be fewer than orders (an order is at least one unit; a multipack is more). Days entered before 29 Nov 2026 have no units; correcting one of them needs its units. The dispatch team enters them on **Daily dispatch** once the day's labels have been taken, with an optional note (e.g. "printer down"). Saving a day again corrects it; who entered it and who corrected it, and when, are kept (and in the Audit log). Whole numbers, 0 or more.
- The team has its own **Dispatch** login (created in Supabase, role set in Admin). Admins and the India team can also enter it; viewers read it.
- The **Dashboard** (and Daily dispatch) shows a chart with two lines, **orders** (blue) and **units** (orange), and a period switch: **Last 30 days**, **Last month** (the previous calendar month), **Last 3 months**, **Last 6 months**, **Last 12 months**, or **Custom** (From and To dates, To not after today; DSP-05). Up to 3 months (92 days) there is a point per day; longer periods show weekly totals (Monday to Sunday). A day not entered is a gap, not 0; a day with a note has a ringed dot. Hover or tap for the figures, units per order and the note; "Show the figures" lists them as a table. The last period chosen is remembered on that device.
- Above the chart: **orders**, **units** and **units per order** for the period, each compared with the period of the same length just before it (e.g. "+8% on the period before"; for Custom, the same number of days just before). On **Daily dispatch** the list of **past dispatches** follows the chosen period too (with who entered and corrected each day). Units per order uses only days with both figures.
- **Dispatch days** are set in Admin → Daily dispatch (Monday to Saturday to begin with). If a dispatch day isn't entered, a **"Daily dispatch not entered: Monday 23 Nov 2026"** flag is raised the next day (by the daily job, or by the first page opened that day), and it clears when the day is entered. Only days from 29 Nov 2026 are checked. This flag doesn't create a case to begin with (Admin → Cases can turn it on, for Everyone).

## 6e. Operating costs (OPX-01..OPX-03)

- The **Operating costs** tab shows what it costs to run the business. **Only admins and the super admin** see it or enter figures; the India team, viewers and Dispatch logins don't see it at all (enforced in the database).
- **Colleagues** (Operating costs → Colleagues): everyone paid a salary, with their job, the company that employs them and whether they are paid in £ or ₹. They don't need a login. When someone leaves, untick **Active**: their past salaries stay in the figures, and they are no longer copied into new months.
- **Enter costs** (one month at a time): each cost has the **date paid**, a **category**, **whose salary** (for Salaries) or what it is (e.g. "Shopify plan"), the **company that pays it**, **£ or ₹**, the amount, and whether it **repeats monthly**. Categories to begin with: Salaries, Rent, Subscriptions, Stationery, Postage, Utilities, Accountancy & legal, Insurance, Bank & card fees, Travel, Other; an admin can add more. A cost can be corrected or removed (both kept in the Audit log).
- **Every cost shows in £ and ₹ (OPX-04):** ₹ costs as entered; £ costs at the day's rate of the date paid (locked on the cost, like ₹ costs). The month's total on Enter costs shows both (e.g. "Total £415.12 · ₹50,000.00"), with a **chart of the last 12 months** (the month being entered is shaded) and a **£ / ₹ switch**. The overview has the same £ / ₹ switch for its totals, chart and breakdowns, and the yearly table shows the ₹ total; % of sales is always worked out in £.
- **₹ is converted to £ at the daily rate of the date paid** (the same ECB rate purchases use, locked on the cost); costs paid before daily rates began (25 Nov 2026) use that month's rate.
- **Copy last month** copies the previous month's costs marked "repeats monthly" (salaries, rent, subscriptions) into the month, on the same day of the month; colleagues who have left are skipped and nothing is copied twice. Then correct any amount that changed.
- The tab shows, for the period chosen (the same switch as Sales: Last month, 3, 6, 12 months, This year, Last year, All): the **total operating cost**, salaries and all other costs, the change on the period before and on the same months last year (a rise shows red), and the cost **as a % of Caemora Group sales** (from the Sales tab); a **line chart** (total, salaries, other costs, last year dashed); and breakdowns **by category**, **salaries by colleague** and **by company** (each company's costs against its own sales). **Yearly totals** (January to December) with % of sales.

## 6f. Returns (RET-01..RET-07)

Replaces the "Return to Address Details 2026" workbook. Everyone can open **Returns** (Dispatch logins too); admins and the India team add and update; viewers and Dispatch logins read. Every change is in the Audit log.
- **Two tabs:** **Customer returns** (eBay, Amazon FBM, Shopify, OnBuy, Etsy: platform, company, product, quantity, return reason, buyer, order ID, refunded to buyer £, carrier, tracking number and date) and **Amazon removals** (company, removal order ID and date, ASIN, FNSKU, product, removal and dispatched quantities, carrier, tracking). Filters: company, platform, status (**In transit**, **Received**, **Actioned**, **Not received**), month; search by product, tracking number or removal ID. A **Track** link opens the carrier's tracking page (Royal Mail, Evri, DPD, Parcelforce, UPS; set in Settings).
- **Product matching:** by FNSKU, then ASIN, then name, against the catalogue. No match: "Product not in catalogue" (a warning on Issues). The app never creates products; an admin adds it on Products and the return is saved again.
- **Receive** (at 2 Copperfield Crescent): date, quantity, and the condition(s) (New/Unopened, Opened/Sellable, Opened/Unsellable). One parcel can be split across conditions; the parts must add up. **Received by** is always the person signed in. A receipt can be corrected until an item has an action.
- **Short:** a removal that arrives short ("Received: 1 of 2, 1 short") raises **Raise Amazon case (removal)**; a short customer return raises **Open platform case**.
- **Action for each item** (from the Actions list): **Back to inventory** (home stock +n, history "+1 returned, removal 261112U1E"), **Refurbish for resale** (shows Refurbishing; "Refurbished" adds it to stock), **Send to Amazon FBA** (held out of home stock, listed on **To send to FBA** until **Sent** with its FBA shipment ID), **Dispose** (no stock change; a **loss** is created at the product's latest landed cost, with the reason chosen, e.g. Expired). Each action keeps the date, who and the remark. When every item has an action the return is **Actioned**. A disposal from an Amazon removal raises **Check Amazon reimbursement**.
- **Chase return:** a return or removal still in transit more than **14 days** after its tracking date raises a case. Closed **Not recovered** → the return is **Not received** and a loss is recorded for the missing units; closed **Reimbursed £x** → a loss and a reimbursement. The short-arrival cases close the same way.
- **Return reasons:** for a date range, the count of customer returns per reason, per product and per platform. **Frequent returns:** 3 or more customer returns of one product within 30 days raises a warning.
- **Settings** (admin): the lists (conditions, actions and what each does, loss reasons, platforms, carriers with their tracking page, return reasons) and the days (14 for Chase return; 3 returns in 30 days).
- **Amazon removal orders are not customer returns (RET-06, 4 Dec 2026).** On **Amazon removals**, each line is a **removal order**: ID, company, **type** (**Return to address**, shipped back to us; **Disposal**, Amazon destroys it; **Liquidation**, Amazon sells it off and pays a little), request date. Under it, each **product** (from the catalogue) with Amazon's **requested**, **cancelled** and **disposed** quantities and its **Sellable/Unsellable** marking. Amazon's status is worked out: **In process** until everything is shipped, cancelled or disposed, then **Completed** (or **Cancelled**).
  - **Parcels:** a return order can come in several parcels. "Add a parcel" records its tracking, carrier, ship date and how many of each product are in it (never more than is left to ship). Each product in a parcel is then received and actioned as above; "short" counts against what was shipped in that parcel. Cancelled units stay at Amazon and are not short.
  - **Disposal and Liquidation orders** never arrive: the disposed units become a loss at landed cost (reason chosen, e.g. Hazmat, Liquidation), and liquidation money is a reimbursement against it. Units Amazon disposed from a return order are a loss too ("Disposed by Amazon").
  - **Two checks:** **Removal still in process**, units not shipped **60 days** after the request (a case to check the order with Amazon); **Raise Amazon case (removal not received)**, a parcel not received **14 days** after it shipped (instead of "Chase return"). Amazon cases are due a week before **Amazon's claim window** closes (60 days to begin with; check Seller Central and change it in Settings).
- **Customer returns: how the buyer was refunded (RET-07).** After we inspected it, **refund on first scan** (prepaid label), or **returnless refund**; the refund date and the **return postage** we paid. A returnless refund means nothing comes back: it is **Not received** and a loss "Refunded without return" straight away, never chased. A short customer return raises a **SAFE-T claim** (Amazon FBM) or an **eBay case** (eBay).


## 6b. Refunds & losses (LOS-01..LOS-07)

- The **Refunds & losses** tab (renamed from Losses on 5 Dec 2026) is the one register of stock lost or written off, so it can be accounted for every month. Everyone who edits (admins and the India team) records losses; viewers read; only an admin deletes. Every change is in the Audit log.
- **Reason** comes from an admin list (Returns → Settings → Loss reasons): e.g. Shipment shortage, Lost in post, Damaged return, Refund – buyer kept item, Disposed by Amazon, Expired. Losses recorded before 5 Dec keep their old type as the reason.
- **Source:** where the loss came from — a box shortage, a customer return, an Amazon removal order (disposal, liquidation, or units not received), or **Manual**. The register links straight to the source record (LOS-05 AC1).
- **Value:** units × the product's **landed cost**, in £ and, where the cost was in ₹, in ₹ as well (₹ and £ are never added together). With no landed cost, the line shows **Value needed** until someone enters the cost by hand; a cost typed in shows **Entered by hand**.
- **Gross = units × landed cost + refund to the buyer. Net = gross − reimbursements.** On a loss's page, anyone who edits adds **reimbursements** (date, amount in £ or ₹, units covered, reference); the page shows units still open. The older "Recovered" figure still counts as reimbursed.
- **Box shortages (LOS-05 AC3):** a shortage case closed **Not recovered** creates the loss (the missing units at that purchase line's landed cost); **Amazon reimbursed £x** creates the loss and the £x reimbursement, so it nets to the difference. Other outcomes (units found, replacement sent, supplier credit note) create no loss.
- A box marked **Lost** shows **Record as loss**: one loss per product in the box, with each line's own landed cost, and how many units are already recorded (so nothing is counted twice).
- **Summary (LOS-07):** for the month, totals per company and per reason with Gross / Reimbursed / Net in £ and in ₹ in separate columns, plus the refunds given to buyers on customer returns that month (and return postage). Below, a **monthly report** for the last 12 months (net loss by reason and company). **Export** (CSV, same filters) has every field: CAE ID, reason, source, ₹ and £ values, reimbursements, units open, entered by hand, imported.

## 6g. Supplier checks (SUP-01..SUP-04)

Why: the Indian supplier pays the courier and bills us a **courier per unit** on each product line. The courier charges per box (a box can't go over **23 kg**), and the supplier spreads each box's bill over the products in it, so one product's courier can change from month to month just from how boxes were mixed. That makes a single product's courier impossible to check. But spreading **cannot change what a box costs per kg**: only a real change in the courier's rate can. So these checks look at boxes and per-kg figures, and ask for the courier's own bill.

- **Box weight (SUP-01).** Every screen that creates a box (New shipment, New purchase → New shipment, Put in a box) requires the **box weight in kg** from the courier's waybill; it can be filled in or corrected on the box later. Boxes from before 6 Dec 2026 and the Excel upload have none: they use the **assumed** weight (23 kg, a setting) and are marked *assumed*.
- **Courier on this box.** Each box shows (to whoever opens it, the India team included) the courier charged on it: units × courier per unit for every product in it (a line split over boxes counts only its units in this box), the weight, and **₹ per kg**. It is a plain fact about their own entry, and it makes clear that per-kg figures are looked at.
- **Supplier checks tab (admins and the super admin only; the database refuses anyone else).** Supplier (Peace Enterprises to begin with) and period (6, 12 or 24 months).
  - **Tiles:** courier paid and as % of goods; **extra courier paid** against each product's first month in the period (units × increase), and the same for price; how often courier and price went up and down month to month; how many products' courier went **up and stayed up**.
  - **Courier per kg:** a line chart of each supplier's median ₹/kg per month, and every box: units, products, courier charged, weight, ₹/kg, the supplier's **usual** ₹/kg (median of the 3 months before, a setting) and **vs usual** (red at +10% or more). No automatic warnings (Clayton's choice): sort by eye.
  - **Courier by product (SUP-02):** per product: courier first → latest, lowest, ups/downs, extra paid; price first → latest and extra paid; the reasons given. Products whose courier went up and stayed up come first. Open a product for its month-by-month history.
  - **Courier invoices (SUP-03):** each courier bill against what was charged to us on the boxes it covers (same currency): the difference in ₹ and %.
- **Courier invoices (SUP-03).** On each box, **Courier invoice** shows the bill(s) for it, or "No courier invoice yet", with an upload: invoice number, date, amount (₹ or £), courier, the file (PDF or photo, required), and ticks for the boxes it covers (boxes sent within 14 days either side are offered). The Shipments list shows each box's weight and courier invoice. From **1 Jan 2027** (a setting), a box with ₹ purchases still without a courier invoice **14 days** after it was sent raises **No courier invoice**, a case for the person who entered the box; it clears when the bill is added. The India team uploads; only an admin deletes. Everything is in the Audit log.
- **A reason for an increase (SUP-04).** When a purchase line's courier or price is **higher than that supplier's last line for the product** (same currency), New purchase shows "Courier is up from ₹105 to ₹110 since invoice PE-1 (Oct 2026). Reason *" and won't save without one; the reason is kept on the line, can be edited on the line, and shows in Courier by product. The database requires it for invoices from **Jan 2027** (a setting; earlier months are the test data and the Excel upload).

## 7. Flags (shown on Issues → All warnings)

**Flags and cases are one tab, Issues (FLG-05, 1 Dec 2026).** It opens on **To do**: the cases (warnings that need someone to act, with an owner and a due date; the India team sees only theirs), with related ones for one shipment or invoice as one row. **All warnings** lists every flag with filters (type, company, severity; Open, Seen, Resolved); a warning that has a to-do shows who has it and when it is due, and links to it. An admin can **Mark seen**, **Resolve**, or **Assign to…** any warning: that makes it a to-do for someone (with an optional note), even a type that doesn't create cases by itself; money warnings only go to an admin. The old Flags and Cases addresses open Issues. The red badge on Issues counts your open to-dos; the dashboard's warning tiles open All warnings.

Raised and cleared automatically on every save (and nightly if the Supabase scheduled job is enabled). Thresholds are in Admin.

| Flag | When |
|---|---|
| Price changed | unit price moved more than 5% vs the previous month |
| Courier changed | courier per unit changed vs the previous month |
| Courier > product price | courier per unit above the unit price |
| Courier above rate card | above the product's agreed courier rate (critical) |
| No invoice number / No invoice date | missing on a line |
| No invoice attached | a stock line with an invoice number but no file for that company, supplier and invoice number (lines entered from 29 Nov 2026 only); clears when the file is attached. Creates a case for the person who entered it |
| Not in a shipment after 14 days | a stock line whose units aren't all in a box 14 days after its invoice date (the days are in Admin → Flag thresholds; lines entered from 29 Nov 2026 only); clears once it is boxed. No case to begin with |
| Daily dispatch not entered | see §6d |
| No price | blank or ₹0 price (critical) |
| Looks like £ entered as ₹ | a ₹ price under ₹20 |
| Short/defective, no remark | a short line with no remark |
| In transit too long | more than 21 days |
| Duplicate tracking no. | same tracking number on two boxes |
| Unconfirmed payment / Payment without reference | payments (India team cannot see these) |
| Edit to settled month | an admin changed a settled month (critical) |
| Check with supplier | a **Home** box line is short or defective |
| Raise Amazon case | an **Amazon** box line is short or defective |

A flag a person resolved stays resolved; one cleared automatically re-opens if the problem returns.

## 8. Cases (FLG-03)

- A **case** is a flag that needs someone to act. It has an **owner**, a **status** (Open, In progress, Resolved; it changes by itself: **In progress** once a reference is added, **Resolved** when resolved; there are no status buttons, FLG-04) and a **due date** (3 working days, Mon–Fri; bank holidays not skipped).
- **Which flags create cases** and **who gets them** are set in **Admin → Cases**: the person who entered it, a named person, the admin, or **Everyone** (every admin and India team member sees it; it closes for all when one person acts). To begin with: no invoice number, no invoice date, no price and courier above rate card go to the person who entered the line; "Check with supplier" and "Raise Amazon case" go to the admin until someone is chosen. Lines with no person (spreadsheet imports) go to the admin.
- **Payment and money cases only ever go to an admin**, and the India team never sees them.
- People see their open cases on **Issues → To do**, with a red number badge on the Issues menu item (since 28 Nov 2026 not on the dashboard). Overdue cases are red.
- A case **closes by itself** when the problem is fixed ("Resolved by fix"). Otherwise the owner presses **Resolve** and must add a note. An admin can **reassign** with a note; the history keeps every step.
- **Shortage cases:** enter the **Amazon case ID** ("Case raised with Amazon"; also saved on the box line for the future Amazon claims screen, SHP-05). Close with the **outcome**: units found, replacement sent, supplier credit note, or Amazon reimbursed (with the £ amount). The box then shows "Shortage resolved".
- **Related cases are dealt with together (FLG-04).** Cases about one **shipment** (e.g. three products short in one Amazon box) are related, and so are purchase-line cases for one **invoice** (e.g. "No invoice attached" on three lines of one invoice; a line with no invoice number goes with its shipment). The **Cases** list shows them as one row ("FBA15XYZ · 3 cases", earliest due date). Opening any of them shows every open case of that shipment or invoice you can act on, ticked: enter **one** Amazon case ID or supplier reference for all of them, each product's outcome and £ amount, one note, and press **Resolve all**. Each case still gets its own history entry; if one line is wrong (e.g. "Amazon reimbursed" with no £), nothing is saved. Cases belonging to someone else are listed but can't be ticked. A resolved case has a **Reopen** button for its owner or an admin.
- Flags that were already open when cases were introduced (27 Nov 2026) did **not** become cases.

## 9. Products

The product master holds each product's name, its listings (company, FNSKU, ASIN) and its **agreed courier rate** with the month it applies from (admin only). Purchases are checked against it.

- **From the first letter (PRD-09).** As you type a product name in New purchase, existing products are listed under "Already created" (names starting with what you typed first, then names containing it, up to 8), so you can pick one instead of adding it again.
- **No duplicates (PRD-08).** Adding a new product (New purchase → "+ Create … as a new catalogue product") checks what already exists: the same name ignoring capitals, spaces and punctuation, or an FNSKU/ASIN already on another product. An exact match shows "Already created: …" with **Use this one**, and saving it is refused (the database refuses it too). Similar names (e.g. the same name with "(pack of 2)") are listed but can still be saved. The same product listed by another company is fine. Existing products are not changed.

- **Chosen from the catalogue, everywhere (PRD-10).** Wherever a product is chosen (Returns, Losses, New purchase, Product margins) it is picked from the catalogue with one product picker: type part of the name, the **CAE ID**, an FNSKU or an ASIN. Nothing can be typed in freely, and the database refuses a return or margin line entered on screen without a catalogue product (rows imported from the old returns workbook may wait, flagged "Product not in catalogue", until an admin picks the product). On an Amazon removal, typing the FNSKU or ASIN pre-selects the matching product to confirm.
- **Creating a product.** Only New purchase and Product margins can create one, and only after the notice *"This will create "…" in the product catalogue with ID CAE0281. Continue?"*. Returns and Refunds & losses can't create products (an admin adds them on Products).
- **CAE ID (PRD-10).** Every catalogue product has a **CAE ID** (CAE0001, CAE0002, …), given automatically in sequence when it is created; it can't be changed and numbers are never reused. It shows on Products (and can be searched), in the picker and on margin lines. When this started (4 Dec 2026): a product linked to a margin line kept that line's ID; every other product was numbered after the highest ID in use, alphabetically.

## 10. Product margins (MRG-01 to MRG-09)

- A separate section with its own data; it never changes purchases, shipments or payments. Everyone can see it; only an admin changes it.
- **One line per product.** Entered once: name, ASIN, FNSKU, product cost and courier cost (₹ or £), and the exchange rate (locked on the line until "Use today's rate"). **Landed cost** is worked out once and used by every platform.
- **Per platform** (Amazon FBA and Amazon FBM, shown together under "Amazon"; eBay, Shopify, OnBuy, Etsy): the company that sells it there (sets the tax), the selling price, and that platform's own costs.
- **Product cost and courier cost are required** (0 is a valid courier cost). A ₹ product cost under ₹20 or a £ product cost over £50 asks "Is the currency right?" with Change / Keep (limits are settings) (MRG-11).
- **The calculators (MRG-22, MRG-23).** Each platform has its own compact calculator, side by side (three to a row on a wide screen) so they can be compared on one screen; hidden platforms are left out. Each has the company (sets the tax) in its header, a green display with profit per unit, ROI, final cost and the status (red when below target, or whenever profit or ROI is negative, even before a cost is entered), the selling price as the big blue key, that platform's costs and tax % as one-line keys, quick buttons **−10p**, **+10p**, **.99** (same pound, 99p) and **Min £x** (lowest price for the ROI target), and a **Receipt** that opens to print the breakdown down to profit and ROI, with Listed/Not listed and Hide beside it. The comparison table of all platforms is underneath. Read-only for the India team and viewers.
- Each platform shows a **breakdown**: every fee with its % and its £ amount (2 decimals, lined up), VAT on its own line, then final cost and profit (MRG-12). Advertising is called **Ads** everywhere: "Ads (£ per unit)" or "Ads %" (MRG-13).
- **Formulas.** Amazon FBA: referral fee % of price + VAT on it, FBA fee + VAT on it, FBA surcharge (2% of FBA fee), Digital Services Tax (2% of referral + FBA fee), miscellaneous, Ads £ per unit. Amazon FBM: referral fee + VAT on it, Digital Services Tax (2% of referral fee), local courier, miscellaneous, Ads £ per unit (no FBA fee, VAT on it or surcharge). eBay: selling fee 12.8% + category fee % (per product) + fixed £0.30, with VAT on all three together; Ads % with VAT; shipping and misc. Shopify **selling fee %**, OnBuy **sales fee %**, Etsy **transaction fee %** and **payment fee £0.20**, plus any fixed and payment processing fees, with that platform's VAT on fees (a setting, 0% until known); Ads %; shipping and misc. Every % rate is an admin setting, except the eBay category fee, which is per product. **Tax** = price × the company's VAT (or the line's own rate). **Profit** = price − final cost. **ROI** = profit ÷ landed cost.
- Shows **Best return**, **Below target** (ROI under 25%, in red), **Not priced**, **Fees not set up** (Shopify, OnBuy and Etsy fees start at 0 until entered), and the **lowest price for the ROI target**. Platforms not sold on can be hidden. Price history is kept.
- **Linked to the catalogue (PRD-10).** Every margin line belongs to a catalogue product (one line per product) and shows that product's CAE ID. New lines pick the product (or create it, with the notice). Lines made before 4 Dec 2026 were linked automatically by FNSKU, ASIN or exact name; any left show **Not linked** and keep their own ID until an admin chooses their product, when they take the product's ID (the old one stays in the change history).
- **Caemora product ID (MRG-21; now the catalogue's, PRD-10).** Every margin line has an ID **CAE + its number in the catalogue**, e.g. CAE0001, given automatically in order when the line is created. It is required, can't be changed or typed in, and a number is never reused (even if a line is deleted or merged). It shows on the line, in the list (searchable) and first in the export.
- **Already created, from the first letter (MRG-20).** Typing a new line's name lists existing lines that start with or contain it (up to 8), each with its CAE ID and "Open it".
- **No duplicate lines (MRG-19).** A new line with the same name (ignoring capitals, spaces and punctuation), ASIN or FNSKU as an existing line shows "Already created: …" with **Open it**, and is not saved. Similar names are listed only.
- Old separate Amazon/eBay lines for the same product are offered as **possible matches**; an admin confirms each one (choosing whose costs to keep). Nothing merges on its own.

## 11. Audit log

Every add, change and delete made in the app is recorded with who and when, plus sign-ins, sign-outs and failed sign-ins (with the email typed). Viewing pages is not recorded. The log cannot be edited or deleted, by anyone. Admins see it in plain English, with every time shown in **UK time or India time** (a switch at the top; UK unless India is picked; the CSV export uses the same zone and says which): area, what happened, which record, and only the fields that changed (old → new). Filter by person, area, action and dates; export to CSV.
- **Names, not emails (AUD-05):** sign-ins and sign-outs show the person's name. A failed sign-in shows the name and "(wrong password)" when the email belongs to someone, or the email typed and "(no such login)" when it doesn't. The Who column never shows an email.

## 11a. Speed (NFR-07)

Every page should open within a second: its frame and a grey outline of the page appear at once, and the figures fill in straight after.
- The app's server runs in **London** (Vercel region `lhr1`, set in `vercel.json`), next to the Supabase database (London, eu-west-2). Every trip to the database is a few milliseconds, not a trip across the Atlantic.
- Your login is checked once per page, and your profile and the company / supplier / month lists are read once, however many parts of the page need them.
- The Dashboard reads all its figures at the same time.
- The daily checks (stock count overdue, daily dispatch not entered, not in a shipment) run once a day, not on every open.
- On a copy of the live data every Dashboard and Purchases query takes under 100 ms (`bash scripts/perf/time-queries.sh`; the slowest, all purchase lines, about 55 ms).

## 12. What runs on its own

| What | When | Needs |
|---|---|---|
| Flag checks | on every save | nothing |
| Nightly flag refresh and monthly rates from payments | 02:15 nightly | the Supabase `pg_cron` job in the README (optional) |
| Daily £→₹ rate from the ECB | about 15:30 UK time | Vercel cron + `CRON_SECRET` + `SUPABASE_SERVICE_ROLE_KEY` |
| Cases opening and closing | when a flag opens or clears | nothing |
| Stock count overdue, daily dispatch not entered, not in a shipment | once a day: by the daily £→₹ job or the first Dashboard, Inventory or Daily dispatch page opened that UK day, whichever is first (NFR-07). Changing the count day or dispatch days in Admin re-checks at once | nothing |

## 13. How a change goes live

1. If the change touches the database, there is one file in `supabase/updates/`: paste all of it into **Supabase → SQL Editor → New query** and **Run, once**. "Already exists" means it was already applied: the editor runs the whole file as one transaction, so nothing half-applies.
2. Merge the pull request on GitHub. Vercel redeploys the site.
3. `supabase/setup.sql` is the full database for a brand-new project only, never for the live one.

Updates so far, in order: dashboard and invoices (22 Nov) → boxes (25 Nov) → daily FX (25 Nov) → companies and VAT (26 Nov) → margins (26 Nov) → margin platforms (26 Nov) → audit log (27 Nov) → cases and receiving (27 Nov) → company sales (27 Nov) → dashboard India/China charts (28 Nov) → margin fees (28 Nov) → no duplicate products (28 Nov) → CAE product IDs (28 Nov) → losses (28 Nov) → inventory (29 Nov) → dispatch and purchase checks (29 Nov) → speed (29 Nov) → super admin, part 1 then part 2 as separate queries (29 Nov) → dispatch units (29 Nov) → sales tab (29 Nov) → row counts and case groups (30 Nov) → operating costs (1 Dec) → product owners and costs in ₹ (1 Dec) → issues (1 Dec) → returns (4 Dec) → catalogue products and CAE IDs (4 Dec) → removal orders (4 Dec) → sales tiles as a line (5 Dec, no database change).

## 14. Decisions log

| Date | Decision |
|---|---|
| 21 Nov 2026 | Reconciliation is per supplier × company × month; each company pays for the stock sent to it |
| 22 Nov 2026 | Future purchases must have an invoice date; invoice files can be uploaded |
| 25 Nov 2026 | Daily ECB rate applies from 25 Nov 2026 onwards only; earlier lines keep the monthly rate |
| 25 Nov 2026 | Receipts are recorded per box for split lines; Home/FBM boxes may mix companies; contents fixed once received |
| 26 Nov 2026 | Company names and Default VAT as in §2; codes unchanged |
| 26 Nov 2026 | Margins: eBay fee 12.8% + £0.30; DST 2% of referral + FBA; Amazon ads £/unit, eBay ads %; admin-only editing; no import of old margin sheets |
| 26 Nov 2026 | MRG-09: one line per product across platforms; Amazon "Fees" = everything between landed cost and tax (£5.38 in the example); merges only when an admin confirms, choosing whose costs to keep; "Copy to another company" replaced by each platform's company |
| 27 Nov 2026 | App renamed "CIMS - (Caemora Inventory Management System)"; Margins renamed "Product margins" |
| 27 Nov 2026 | Audit log: admins only; sign-ins, sign-outs and failed sign-ins recorded; CSV export |
| 27 Nov 2026 | Cases: only new flags become cases; starting case types and owners as in §8; working days Mon–Fri |
| 27 Nov 2026 | Receiving: "received" includes defective; short = sent − received; more than sent is refused for now; Amazon case ID kept on the box line for SHP-05 (built later) |
| 27 Nov 2026 | PUR-07: Purchases grouped by shipment, with a plain-list switch; a shipment shows only the selected month's lines (others counted on its header) |
| 27 Nov 2026 | PUR-07 AC7: each shipment on the Purchases tab ends with a total row: units, goods, courier paid, total (per currency) |
| 29 Nov 2026 | INV-01..06: Inventory at 2 Copperfield Crescent. Stock products only; deliveries add good units (received − defective); deliveries before go-live not added; a count replaces what was saved before it; a count in the 7 days up to the count day covers it; overdue checked daily and on opening; reorder cases go to Everyone and close for all when one person marks Ordered; the overdue flag doesn't create a case to begin with |
| 29 Nov 2026 | DSP-01..03: a daily MFN dispatch figure, one total for all accounts and platforms, entered by a new **Dispatch** login (Dashboard and Daily dispatch only); line chart of the last 30 days on the dashboard, gaps for days not entered; dispatch days Monday to Saturday (editable); a missed day is flagged the next day, no case to begin with |
| 29 Nov 2026 | INV-F1: the Invoices tab is removed; invoice files are opened and attached from Purchases. "No invoice attached" is flagged for stock lines entered from 29 Nov 2026 only (older lines are not flagged) and creates a case for whoever entered the line. Shipments are linked to purchases: a stock line entered from 29 Nov 2026 and not fully boxed 14 days after its invoice date is flagged "Not in a shipment" (no case to begin with). /invoices now opens Purchases |
| 29 Nov 2026 | NFR-07: pages open within 1 second. App server moved to London (lhr1) next to the database; one login check per page (the Dispatch-only check moved from the middleware into the app layout); company / supplier / month lists read once per page; the Dashboard reads everything at once; the daily checks run once a day (daily job or first page opened) instead of on every Dashboard open; a grey outline of the page shows while it loads |
| 29 Nov 2026 | ROLE-01: a super admin above admin, exactly one (Clayton). Only the super admin activates logins, changes any role or name and overrides the monthly ₹/£ rate; admins keep everything else and see users and rates read-only. The super admin can't be demoted or deactivated from the app; a direct fix in Supabase still can if ever needed. The live update is in two parts because Supabase can't use a new role in the same run that adds it |
| 29 Nov 2026 | DSP-04: units dispatched recorded with orders every day (required; never fewer than orders). Chart shows orders and units as two lines with a period switch (30 days, previous calendar month, 3, 6, 12 months; weekly points for 6 and 12 months) and totals compared with the period before. "MFN" renamed "Merchant fulfilled orders" on every screen. Older days without units are kept as they are |
| 29 Nov 2026 | SAL-01..03: a Sales tab for everyone (Dispatch logins too). Sales entered by the super admin only (was any admin, DSH-04), for all seven companies. Caemora Group = all seven together, separate from Caemora Ltd, shown on top (tab and dashboard). Periods: last month, 3/6/12 complete months, this year, last year, all; compared with the period before and the same months last year (dashed Group line); companies added to the chart by ticking; yearly totals by calendar year. Entry grid: last 24 months, or an earlier year |
| 30 Nov 2026 | INV-07: Save next to each product on the count sheet, plus Save all at the top and bottom; one visit to the sheet is one count; saving a product again in it replaces its figure (old one kept) unless a delivery came in between |
| 30 Nov 2026 | DSP-05: Custom period (From/To) on the dispatch chart; compared with the same number of days before; weekly over 92 days; the past dispatches list follows the period |
| 30 Nov 2026 | FLG-04: related cases (same shipment; purchase-line cases by invoice) shown as one row and resolved together: one reference for all, each product's outcome, one note, all or nothing. No status buttons: In progress when a reference is added; Reopen kept |
| 1 Dec 2026 | OPX-01..03: Operating costs tab, seen and entered by admins and the super admin only. Colleagues list (no login needed; leavers keep their history). Each cost has date paid, category, whose salary, the company that pays, £ or ₹; ₹ at the daily rate of the date paid (month's rate before 25 Nov 2026). Copy last month for costs marked repeats monthly. Totals, % of Caemora Group sales (from the Sales tab), line chart (total, salaries, other, last year dashed; categories as a bar list, not lines), breakdowns by category, colleague and company, yearly totals |
| 1 Dec 2026 | INV-08: a product owner per product (anyone in the company, from the colleagues list; an admin sets it); an Action column for everyone: "Contact for reorder: <name>" (no unit count), "No product owner set", or who ordered it; the reorder case names the contact; reorder cases still go to everyone |
| 1 Dec 2026 | OPX-04: operating costs in £ and ₹ (£ costs also lock the day's rate); totals in both on Enter costs with a 12-month chart and a £ / ₹ switch; the overview has the switch too. Fixed: after "Cost added" the currency box and the amount's label could disagree |
| 1 Dec 2026 | AUD-05: the audit log shows people's names, not emails (failed sign-ins show the name if the email is someone's, otherwise the email typed) |
| 1 Dec 2026 | FLG-05: Flags and Cases merged into one "Issues" tab, opening on To do (cases, grouped by shipment/invoice), with All warnings (every flag) one click away. Admins can Assign any warning as a to-do (money ones to admins only). Old /flags and /cases addresses redirect; each case keeps its own page |
| 4 Dec 2026 | RET-01..05: Returns replaces the returns workbook. One register for customer returns and Amazon removals; products matched by FNSKU, ASIN, name (never created); received by the person signed in; split by condition; actions from an admin list (each says what it does: stock, refurbish, FBA, loss); disposals and missing units become losses in the existing Losses register (extended, not a second one; to be renamed "Refunds & losses" in LOS-05..07); cases: Chase return (14 days), Raise Amazon case (removal), Open platform case, Check Amazon reimbursement; Frequent returns warning (3 in 30 days). Every list and day count is a setting. Every role can open Returns; admins and the India team edit. GS = Goasales, OB = Caemora Ltd (for the import) |
| 4 Dec 2026 | PRD-10: products are always chosen from the catalogue (one picker: name, CAE ID, FNSKU, ASIN); only New purchase and Product margins create one, after a notice that it goes into the catalogue with its CAE ID. The CAE ID belongs to the catalogue product (one sequence); margin lines are linked to a product (one each) and show its ID. Existing data: margin lines linked by FNSKU, ASIN or name; their products kept the line's ID; other products numbered after the highest ID, alphabetically; unmatched margin lines "Not linked". Who can create products is unchanged (admins and the India team from a purchase; admins from margins), always after the notice |
| 4 Dec 2026 | RET-06/RET-07 (after checking how Amazon works): removal orders have products and parcels (several tracking numbers per order); Return, Disposal and Liquidation types; disposals and liquidations go straight to losses (liquidation money as a reimbursement); short counts against what was shipped; two checks (still in process after 60 days; shipped not received after 14); Amazon cases due before the claim window (a setting, 60 days to begin with). Customer returns record the refund type (after inspection, first scan, returnless), date and return postage; returnless = loss, no chase; SAFE-T claim / eBay case named. Removal fees not recorded for now. Removals entered before became one-product orders |
| 5 Dec 2026 | LOS-05..07: Losses renamed "Refunds & losses". Each loss has a reason (admin list), a source linked to its record, a value at landed cost (£, and ₹ where the cost was in ₹; never added together; "Value needed" until entered by hand when there is no cost) and reimbursements (gross − reimbursed = net, units open). A shortage case closed "Not recovered" makes a loss; "Amazon reimbursed £x" makes the loss plus the reimbursement. Old losses keep their figures (type → reason; recovered counts as reimbursed) |
| 6 Dec 2026 | SUP-12: suppliers are added in the app (Purchases → Suppliers, or + New supplier on New purchase) by admins and the India team; only admins edit or switch them off; never deleted; near-duplicate names refused |
| 6 Dec 2026 | SHP-09: deleting a box needs the super admin's approval: others ask with a reason (a to-do for the super admin), who approves or rejects; the box and its contents are kept on the request; purchase lines stay; enforced in the database |
| 6 Dec 2026 | DSH-09: the dashboard's "Sales, last 12 months" uses the Sales tab's months (12 complete months ending last month), so the totals match; it used to include the current, unfinished month |
| 6 Dec 2026 | SUP-01..04: Supplier checks, to see whether the Indian supplier's courier charges are fair without accusing anyone. The courier is checked per box and per kg (spreading over products can't change it), not per product; box weight required on new boxes (23 kg assumed for older ones); the courier's own invoice uploaded per box and compared with what was charged ("No courier invoice" case from 1 Jan 2027); every courier or price increase needs a reason (required by the database from Jan 2027). Comparisons and totals are admin-only until Clayton decides what the supplier sees; the box's own ₹/kg is shown to whoever enters it. No automatic tolerance warnings |
| 5 Dec 2026 | DSH-08: the dashboard's sales tiles (Caemora Group and the four companies) can show a line or bars, one switch for all, Line first, remembered per device |
| 28 Nov 2026 | LOS-01..04: Losses tab. Four types (the two "damaged return" items are one type); net loss = landed cost + refund − recovered, in £; admins and India team record, viewers read, admin deletes; recordable in settled months; a lost box offers "Record as loss" (by button, never automatic) |
| 28 Nov 2026 | DSH-07: platform logos added to the dashboard ticker after the companies; Amazon and OnBuy shown as names (their logos aren't in the free icon set; Clayton can supply files) |
| 28 Nov 2026 | MRG-22 AC5: the calculator display turns red for any loss (negative profit or ROI), not only below the ROI target |
| 28 Nov 2026 | MRG-23: one smaller calculator per platform, all side by side (replaces MRG-22's tabs); receipt opens per calculator |
| 28 Nov 2026 | MRG-22: the margin line looks and works like a calculator (display, keys, −10p/+10p/Round .99/Min buttons) with a till receipt of the breakdown; figures unchanged |
| 28 Nov 2026 | Column headings over figures are right-aligned with them on every table (they had been left-aligned, so figures looked as if they sat under the next heading) |
| 28 Nov 2026 | PRD-09 / MRG-20: existing products listed from the first letter typed ("Already created", starts-with first, up to 8; a notice only). MRG-21: Caemora product ID CAE0001… on every margin line, automatic, in order, fixed, never reused; existing lines numbered in creation order |
| 28 Nov 2026 | PRD-08 / MRG-19: a new product or margin line that already exists (same name ignoring capitals/spaces/punctuation, or ASIN/FNSKU) is refused with "Already created: …"; similar names are only warned about; existing data unchanged |
| 28 Nov 2026 | MRG-10..18: Product margins second in the menu; costs required with a currency check (₹ under 20, £ over 50); fees shown as % and £ with VAT lines; "Ads" everywhere; Amazon FBM as its own row beside FBA under "Amazon" (VAT applies to the FBM referral fee; FBA also has a misc field); eBay selling + category fee; Shopify selling fee, OnBuy sales fee, Etsy transaction fee and £0.20 payment fee (existing settings renamed). Shopify/OnBuy/Etsy fee VAT stays a setting at 0% until known |
| 28 Nov 2026 | Audit log times can be shown in UK time or India time (switch on the screen, also used by the CSV). Dashboard: the sales tiles moved up, straight after the exchange rate |
| 28 Nov 2026 | DSH-06 (revised): one chart per country instead of two, three bars a month (units, price per unit, courier per unit) with units on the left scale and per-unit costs on the right scale, as Clayton chose (option 2); the legend says which scale each bar uses |
| 28 Nov 2026 | DSH-06: the dashboard's single "Units ordered per month" chart (DSH-01) is replaced by two diagrams: India (Indian suppliers, ₹) and China (Chinese suppliers, £). Each shows units per month and, below with months lined up, average price per unit (goods ÷ units) and courier per unit (courier ÷ units). Other suppliers (e.g. UK packaging) are not in either |
| 28 Nov 2026 | DSH-05: a moving company ticker at the top of the dashboard (Caemora and YouDent logos from Clayton's image; Goenche Ltd and ARC UK G Ltd as names). "My cases" removed from the dashboard (changes FLG-03 AC2): the Cases tab and its menu badge are enough |
| 27 Nov 2026 | DSH-04: dashboard drops "Balance owed to suppliers" and "Open flags by type"; shows last-12-months sales for CMR, ARC, YD and GOE; sales typed in by an admin for now (automation later); £ including VAT, all platforms; everyone can see them |
