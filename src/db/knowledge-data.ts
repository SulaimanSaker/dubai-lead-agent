/**
 * The agency's guide: short articles on buying and renting in Dubai, searched by the search_knowledge tool.
 *
 * - Agency-written, trusted content. Listing descriptions are different: they could come from an outside feed.
 * - Every AED amount in an article's text is also in `amountsAed`, because the price guard trusts only `…Aed` number
 *   fields, never free text (ADR 0009). A test checks this with the guard's own parser.
 * - General information, not legal or financial advice. Facts were checked against the listed sources on
 *   `checkedOn`. Things that change often or depend on the person (visa rules, a bank's lending) point to a human
 *   instead of giving a number.
 */
export interface KnowledgeArticle {
  /** kebab-case, stable: eval cases and the retrieval test set refer to it. */
  id: string;
  title: string;
  /** English. The model translates when it answers in Arabic. */
  text: string;
  /** Extra search words buyers use that the text may not contain, in English and Arabic. */
  keywords: readonly string[];
  /** Every AED amount the text mentions, so the price guard can allow them. */
  amountsAed: readonly number[];
  sources: readonly { name: string; url: string }[];
  /** YYYY-MM-DD */
  checkedOn: string;
}

const CHECKED_ON = "2026-11-29";

export const KNOWLEDGE_ARTICLES: readonly KnowledgeArticle[] = [
  {
    id: "dld-transfer-fee",
    title: "Dubai Land Department (DLD) fees when you buy",
    text:
      "When a property is sold in Dubai, the Dubai Land Department charges a transfer fee of 4% of the sale " +
      "price. The sale contract says who pays it; in most sales the buyer does. The transfer is registered at a " +
      "Real Estate Registration Trustee office, which charges AED 4,000 + VAT when the price is AED 500,000 or " +
      "more, and AED 2,000 + VAT when it is lower. There are also small DLD admin fees, for example for the " +
      "title deed. Off-plan purchases pay the same 4% when the sale is registered in Oqood.",
    keywords: [
      "DLD fee",
      "transfer fee",
      "land department",
      "registration fee",
      "buying costs",
      "trustee",
      "title deed",
      "رسوم دائرة الأراضي",
      "رسوم نقل الملكية",
      "رسوم التسجيل",
      "تكاليف الشراء",
      "سند الملكية",
    ],
    amountsAed: [4_000, 500_000, 2_000],
    sources: [
      {
        name: "Dubai Land Department: Property Sale Registration",
        url: "https://dubailand.gov.ae/en/eservices/request-for-sale-registration",
      },
    ],
    checkedOn: CHECKED_ON,
  },
  {
    id: "mortgage-registration-fee",
    title: "Mortgage registration fee",
    text:
      "If you buy with a mortgage, the Dubai Land Department registers the mortgage and charges 0.25% of the " +
      "loan amount (not of the property price), plus small admin fees. The bank arranges the registration. Since " +
      "2025, banks may not add the DLD fees or the agency commission to the loan, so plan to pay those yourself " +
      "upfront.",
    keywords: [
      "mortgage fee",
      "home loan",
      "bank loan",
      "mortgage registration",
      "رسوم تسجيل الرهن",
      "رهن عقاري",
      "قرض",
      "تمويل عقاري",
    ],
    amountsAed: [],
    sources: [
      {
        name: "Dubai Land Department: Registering the sale of a mortgaged property",
        url: "https://dubailand.gov.ae/en/eservices/registering-the-sale-of-a-mortgaged-property/",
      },
      {
        name: "The National: New Central Bank rules on upfront property costs (Jan 2025)",
        url: "https://www.thenationalnews.com/business/property/2025/01/25/uae-property-mortgages-fees",
      },
    ],
    checkedOn: CHECKED_ON,
  },
  {
    id: "mortgage-limits",
    title: "How much can I borrow? Mortgage limits",
    text:
      "The UAE Central Bank caps how much of a property's value a bank may lend. For an expat buying a first " +
      "home to live in, the cap is 80% of the value for a property up to AED 5 million, and 70% above that. UAE " +
      "nationals, second homes, investment properties and off-plan purchases have different caps. Banks add " +
      "their own rules (salary, age, other debts), so the real amount depends on your case. For advice on your " +
      "own case, speak to a bank or a mortgage adviser.",
    keywords: [
      "mortgage",
      "loan to value",
      "LTV",
      "down payment",
      "borrow",
      "financing",
      "central bank",
      "تمويل عقاري",
      "رهن عقاري",
      "قرض",
      "دفعة أولى",
      "نسبة التمويل",
      "المصرف المركزي",
    ],
    amountsAed: [5_000_000],
    sources: [
      {
        name: "UAE Central Bank Rulebook: Regulations Regarding Mortgage Loans",
        url: "https://rulebook.centralbank.ae/node/2856",
      },
    ],
    checkedOn: CHECKED_ON,
  },
  {
    id: "agency-commission",
    title: "Agency commission",
    text:
      "Agency commission in Dubai is agreed in writing before a deal; it is not fixed by law. The usual market " +
      "rates are 2% of the price when you buy a ready (resale) property and 5% of the annual rent when you rent, " +
      "plus 5% VAT. When you buy off-plan from a developer, the developer usually pays the agent. Only " +
      "RERA-licensed agents may charge commission.",
    keywords: [
      "commission",
      "agent fee",
      "agency fee",
      "broker fee",
      "عمولة",
      "عمولة الوسيط",
      "رسوم الوكالة",
      "سمسار",
    ],
    amountsAed: [],
    sources: [
      {
        name: "Property Finder: Real estate commission in Dubai",
        url: "https://www.propertyfinder.ae/blog/real-estate-commission-dubai",
      },
    ],
    checkedOn: CHECKED_ON,
  },
  {
    id: "ejari",
    title: "Ejari: registering your tenancy contract",
    text:
      "Ejari is the Dubai Land Department's system for registering tenancy contracts. Every rental contract in " +
      "Dubai must be registered in Ejari, and DEWA needs a registered Ejari before it connects electricity and " +
      "water. Registration costs AED 177.75 online (Dubai REST app or the DLD website), or AED 220 at a Real " +
      "Estate Services Trustee centre. The tenant usually pays, unless the contract says otherwise. Ejari is " +
      "renewed every year with the contract.",
    keywords: [
      "Ejari",
      "tenancy contract",
      "rental contract",
      "lease registration",
      "DEWA",
      "إيجاري",
      "ايجاري",
      "عقد الإيجار",
      "تسجيل العقد",
      "ديوا",
      "الكهرباء والماء",
    ],
    amountsAed: [177.75, 220],
    sources: [
      {
        name: "Dubai Land Department: Register / Renew Tenancy Contract",
        url: "https://dubailand.gov.ae/en/eservices/registration-and-renewal-of-lease-application/",
      },
    ],
    checkedOn: CHECKED_ON,
  },
  {
    id: "rental-security-deposit",
    title: "Security deposit when you rent",
    text:
      "Most landlords in Dubai ask for a refundable security deposit of 5% of the annual rent for an unfurnished " +
      "home and 10% for a furnished one. This is market practice; the tenancy contract sets the actual amount. " +
      "You get the deposit back when you move out, if the home is returned in the same condition (normal wear " +
      "and tear excepted) and all bills are paid. Disagreements about a deposit go to the Rental Disputes Centre.",
    keywords: [
      "security deposit",
      "deposit",
      "refund",
      "furnished",
      "unfurnished",
      "renting",
      "مبلغ التأمين",
      "تأمين",
      "ديبوزيت",
      "استرداد",
      "مفروشة",
      "غير مفروشة",
    ],
    amountsAed: [],
    sources: [
      {
        name: "Gulf News: Renting a home in Dubai, how much is the security deposit?",
        url: "https://gulfnews.com/living-in-uae/housing/renting-a-home-in-dubai-how-much-is-the-security-deposit-1.1716906865349",
      },
    ],
    checkedOn: CHECKED_ON,
  },
  {
    id: "rent-increase-rules",
    title: "Rent increases at renewal",
    text:
      "Rent increases in Dubai follow Decree No. 43 of 2013. A landlord who wants to raise the rent at renewal " +
      "must tell the tenant in writing at least 90 days before the contract ends. How much the rent may go up " +
      "depends on how far it is below the average rent for similar homes in the Dubai Land Department's rental " +
      "index; if it is close to the average, no increase is allowed. You can check your own case with the " +
      "rental index calculator on the DLD website or the Dubai REST app.",
    keywords: [
      "rent increase",
      "raise the rent",
      "renewal",
      "rental index",
      "RERA calculator",
      "زيادة الإيجار",
      "رفع الإيجار",
      "تجديد العقد",
      "مؤشر الإيجارات",
      "ريرا",
    ],
    amountsAed: [],
    sources: [
      {
        name: "Dubai Legal Portal: Decree No. (43) of 2013 Determining Rent Increase for Real Property",
        url: "https://dlp.dubai.gov.ae/Legislation%20Reference/2013/Decree%20No.%20%2843%29%20of%202013%20Determining%20Rent%20Increase%20for%20Real%20Property.html",
      },
    ],
    checkedOn: CHECKED_ON,
  },
  {
    id: "eviction-notice",
    title: "When a landlord wants the home back",
    text:
      "A landlord in Dubai can't end a tenancy whenever they like. To take the home back when the contract " +
      "ends because they want to sell it, live in it themselves (or a close relative will), or do major works, " +
      "they must give the tenant 12 months' written notice through a notary public or by registered mail. " +
      "Selling the property does not end the tenancy by itself: the new owner takes over the contract. Disputes " +
      "go to the Rental Disputes Centre.",
    keywords: [
      "eviction",
      "eviction notice",
      "move out",
      "landlord selling",
      "notary",
      "إخلاء",
      "إنذار إخلاء",
      "كاتب العدل",
      "المالك يبيع",
    ],
    amountsAed: [],
    sources: [
      {
        name: "Dubai Legal Portal: Law No. (33) of 2008 amending Law No. (26) of 2007",
        url: "https://dlp.dubai.gov.ae/Legislation%20Reference/2009/Law%20No.%20%2833%29%20of%202008%20Amending%20Law%20No.%20%2826%29%20of%202007.html",
      },
    ],
    checkedOn: CHECKED_ON,
  },
  {
    id: "service-charges",
    title: "Service charges",
    text:
      "Owners of apartments, and of homes in shared communities, pay yearly service charges for the common " +
      "areas: cleaning, security, lifts, pools and maintenance. The rate is per square foot per year and must be " +
      "approved by RERA; you can look up a building's approved rate in the Service Charge Index on the DLD " +
      "website or the Dubai REST app. Charges are paid through the Mollak system. Tenants don't normally pay " +
      "them: the owner does, unless the lease says otherwise.",
    keywords: [
      "service charge",
      "maintenance fee",
      "building fees",
      "owners association",
      "Mollak",
      "رسوم الخدمات",
      "رسوم الصيانة",
      "ملاك",
      "جمعية الملاك",
    ],
    amountsAed: [],
    sources: [
      {
        name: "Dubai Land Department: Service Charge Index",
        url: "https://dubailand.gov.ae/en/eservices/service-charge-index-overview/",
      },
    ],
    checkedOn: CHECKED_ON,
  },
  {
    id: "off-plan-buying",
    title: "Buying off-plan: the steps",
    text:
      "Buying off-plan means buying a home before it is built. The usual steps: pay a reservation deposit, sign " +
      "the Sales and Purchase Agreement (SPA) with the developer, register the purchase in Oqood (the Dubai Land " +
      "Department's register for off-plan sales, which carries the 4% DLD fee), then pay in stages under the " +
      "payment plan until handover, when you receive the title deed. Your payments go into an escrow account " +
      "for that project, registered with DLD, and the developer gets the money only as construction progresses. " +
      "You can check a project's status and escrow account with DLD (Dubai REST app).",
    keywords: [
      "off-plan",
      "off plan",
      "Oqood",
      "escrow",
      "payment plan",
      "handover",
      "developer",
      "under construction",
      "على الخارطة",
      "قيد الإنشاء",
      "عقود",
      "حساب الضمان",
      "خطة الدفع",
      "المطور",
      "التسليم",
    ],
    amountsAed: [],
    sources: [
      {
        name: "Gulf News: Buying an off-plan property in Dubai",
        url: "https://gulfnews.com/business/property/buying-an-off-plan-property-in-dubai-heres-everything-you-need-to-know-1.500434387",
      },
    ],
    checkedOn: CHECKED_ON,
  },
  {
    id: "freehold-ownership",
    title: "Can foreigners buy property in Dubai?",
    text:
      "Foreigners can buy property with full ownership in Dubai's freehold areas, whether or not they live in " +
      "the UAE. The areas are set by law (Regulation No. 3 of 2006, with later additions). Every area where we " +
      "have listings is a freehold area: Dubai Marina, Downtown Dubai, Palm Jumeirah, Business Bay, Jumeirah " +
      "Lake Towers, Jumeirah Village Circle, Dubai Hills Estate and Arabian Ranches.",
    keywords: [
      "freehold",
      "foreigner",
      "expat",
      "non-resident",
      "ownership",
      "can I buy",
      "تملك حر",
      "أجانب",
      "وافد",
      "غير مقيم",
      "التملك",
    ],
    amountsAed: [],
    sources: [
      {
        name: "Dubai Legal Portal: Regulation No. (3) of 2006 (areas for ownership by non-UAE nationals)",
        url: "https://dlp.dubai.gov.ae/Legislation%20Reference/2006/Regulation%20No.%20(3)%20of%202006.html",
      },
    ],
    checkedOn: CHECKED_ON,
  },
  {
    id: "property-visa",
    title: "Residence visa through property",
    text:
      "Owning property in Dubai can make you eligible for a UAE residence visa, including the long-term Golden " +
      "Visa. The minimum property value and the other conditions are set by the government and change from " +
      "time to time, so we don't quote them here: one of our agents will confirm the current rules for your " +
      "case.",
    keywords: [
      "visa",
      "golden visa",
      "residence",
      "residency",
      "investor visa",
      "تأشيرة",
      "فيزا",
      "إقامة",
      "الإقامة الذهبية",
      "مستثمر",
    ],
    amountsAed: [],
    sources: [
      {
        name: "ICP: UAE Golden Residency guide",
        url: "https://icp.gov.ae/en/services/uae-golden-residency/",
      },
      {
        name: "GDRFA Dubai: Issuing a visa to a foreigner who owns property",
        url: "https://www.gdrfad.gov.ae/en/services/d551ce81-52e8-11ea-0320-0050569629e8",
      },
    ],
    checkedOn: CHECKED_ON,
  },
];
