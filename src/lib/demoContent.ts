import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { STATIC_ASSETS } from './assets';
import { invalidatePublicCache } from './publicData';
import { logActivity } from './services';
import type { ArticleComment, CategoryItem, NewsItem, Opportunity } from '../types';

export interface DemoContentSummary {
  categories: number;
  news: number;
  jobs: number;
  scholarships: number;
  tenders: number;
  others: number;
  pages: number;
  comments: number;
  total: number;
}

export interface DemoSeedResult {
  createdOrUpdated: number;
  skipped: number;
  errors: string[];
}

interface DemoPageSeed {
  id: string;
  title: string;
  slug: string;
  content: string;
  imageUrl?: string;
  status: 'published';
  seoTitle: string;
  seoDescription: string;
  isSystem: boolean;
}

const DEMO_REMOVED_LOCAL_KEY = 'rw_demo_removed';
const DEMO_AUTOSEED_SESSION_KEY = 'rw_demo_autoseeded';

const DEMO_CATEGORIES: CategoryItem[] = [
  {
    id: 'demo-cat-news-economy',
    name: 'Economy',
    slug: 'economy',
    module: 'News',
    description: 'Economic policy, investment, trade, and market updates across Rwanda.',
    status: 'active',
    createdAt: '2026-11-01T08:00:00.000Z',
  },
  {
    id: 'demo-cat-news-tech',
    name: 'Technology',
    slug: 'technology',
    module: 'News',
    description: 'Digital innovation, startups, fintech, and ICT transformation.',
    status: 'active',
    createdAt: '2026-11-01T08:00:00.000Z',
  },
  {
    id: 'demo-cat-jobs-tech',
    name: 'Technology & ICT',
    slug: 'technology-ict',
    module: 'Jobs',
    description: 'Software engineering, data science, cybersecurity, and IT roles.',
    status: 'active',
    createdAt: '2026-11-01T08:00:00.000Z',
  },
  {
    id: 'demo-cat-jobs-gov',
    name: 'Government',
    slug: 'government',
    module: 'Jobs',
    description: 'Public sector civil service and parastatal career openings.',
    status: 'active',
    createdAt: '2026-11-01T08:00:00.000Z',
  },
  {
    id: 'demo-cat-jobs-ngo',
    name: 'NGO & Development',
    slug: 'ngo-development',
    module: 'Jobs',
    description: 'International NGOs, UN agencies, and humanitarian roles.',
    status: 'active',
    createdAt: '2026-11-01T08:00:00.000Z',
  },
  {
    id: 'demo-cat-jobs-remote',
    name: 'Remote Jobs',
    slug: 'remote-jobs',
    module: 'Jobs',
    description: 'Location-flexible and remote work opportunities open to candidates in Rwanda.',
    status: 'active',
    createdAt: '2026-11-01T08:00:00.000Z',
  },
  {
    id: 'demo-cat-sch-masters',
    name: 'Master’s & PhD',
    slug: 'masters-phd',
    module: 'Scholarships',
    description: 'Postgraduate fellowships and funded graduate study programs.',
    status: 'active',
    createdAt: '2026-11-01T08:00:00.000Z',
  },
  {
    id: 'demo-cat-sch-undergrad',
    name: 'Undergraduate',
    slug: 'undergraduate',
    module: 'Scholarships',
    description: 'Bachelor degree scholarships and university tuition grants.',
    status: 'active',
    createdAt: '2026-11-01T08:00:00.000Z',
  },
  {
    id: 'demo-cat-ten-ict',
    name: 'ICT & Consulting',
    slug: 'ict-consulting',
    module: 'Tenders',
    description: 'Software procurement, advisory services, and system audits.',
    status: 'active',
    createdAt: '2026-11-01T08:00:00.000Z',
  },
  {
    id: 'demo-cat-ten-infra',
    name: 'Construction & Works',
    slug: 'construction-works',
    module: 'Tenders',
    description: 'Infrastructure construction, energy, and civil engineering tenders.',
    status: 'active',
    createdAt: '2026-11-01T08:00:00.000Z',
  },
  {
    id: 'demo-cat-oth-fellowship',
    name: 'Internships & Grants',
    slug: 'internships-grants',
    module: 'Others',
    description: 'Youth internships, innovation grants, fellowships, and bootcamps.',
    status: 'active',
    createdAt: '2026-11-01T08:00:00.000Z',
  },
];

const DEMO_NEWS: NewsItem[] = [
  {
    id: 'demo-news-1',
    headline: 'Kigali Innovation City Attracts $120M in Regional Tech and Green Energy Commitments',
    subtitle:
      'New multi-year partnerships will expand research labs, startup incubation, and skilled engineering jobs in Rwanda.',
    slug: 'kigali-innovation-city-attracts-120m-regional-tech-commitments',
    summary:
      'International technology partners and development finance institutions have pledged $120 million toward new AI research labs, clean-tech incubators, and engineering talent pipelines at Kigali Innovation City.',
    content: `
      <p><strong>KIGALI</strong> — Regional technology investors and academic institutions have announced a combined <strong>$120 million commitment</strong> to accelerate phase two of Kigali Innovation City (KIC), creating thousands of high-skill opportunities for Rwandan graduates, researchers, and entrepreneurs.</p>
      <h2>Focus Areas for New Investment</h2>
      <p>The funding package prioritizes applied artificial intelligence, climate-resilient agriculture technology, financial inclusion platforms, and renewable energy micro-grids. Construction on two new shared engineering laboratories is scheduled to begin in the first quarter of next year.</p>
      <ul>
        <li><strong>AI &amp; Data Science Center:</strong> Dedicated compute clusters and faculty fellowships for East African researchers.</li>
        <li><strong>Startup Acceleration Fund:</strong> Early-stage seed grants ranging from $25,000 to $150,000 for Rwandan founders.</li>
        <li><strong>Youth Apprenticeship Track:</strong> Paid 6-month placements with international software and engineering firms.</li>
      </ul>
      <blockquote>“Our goal is to ensure Rwandan youth are not merely consumers of digital tools, but architects of solutions that serve the entire continent.”</blockquote>
      <h2>How Citizens Can Benefit</h2>
      <p>Universities and technical institutes across Kigali, Huye, and Musanze will receive curriculum updates aligned with industry certification standards. Application windows for the inaugural fellowship and startup cohorts open next month.</p>
    `,
    imageUrl: STATIC_ASSETS.kigaliPanoramaHero,
    imageCaption: 'Aerial view of Kigali skyline and emerging innovation corridors.',
    publishedAt: '2026-11-12T08:30:00.000Z',
    category: 'Technology',
    language: 'English',
    status: 'published',
    author: 'Jean-Paul Habimana',
    featured: true,
    views: 1240,
    tags: ['Kigali Innovation City', 'Technology', 'Investment', 'Youth Jobs'],
    seoTitle: 'Kigali Innovation City Attracts $120M in Tech Commitments',
    seoDescription:
      'New $120M investment in Kigali Innovation City expands tech labs, startup grants, and youth apprenticeships in Rwanda.',
    relatedArticleIds: ['demo-news-2', 'demo-news-3'],
  },
  {
    id: 'demo-news-2',
    headline: 'U Rwanda rwatangije gahunda nshya yo guteza imbere ubumenyi ngiro n’ikoranabuhanga mu rubyiruko',
    subtitle:
      'Iyi gahunda izafasha abanyeshuri barenga 15,000 kubona amahugurwa y’ubuntu mu bijyanye na mudasobwa n’ubukorikori bugezweho.',
    slug: 'u-rwanda-rwatangije-gahunda-nshya-yubumenyi-ngiro-mu-rubyiruko',
    summary:
      'Minisiteri y’Uburezi ku bufatanye n’abafatanyabikorwa batandukanye batangije ikiciro gishya cya buruse n’amahugurwa bigamije guhanga imirimo mishya mu rubyiruko.',
    content: `
      <p><strong>KIGALI</strong> — Guverinoma y’u Rwanda binyuze mu bigo bishinzwe guteza imbere ubumenyi ngiro n’ikoranabuhanga yatangije gahunda y’imyaka itatu igamije gufasha urubyiruko kugira ubumenyi bukenewe ku isoko ry’umurimo.</p>
      <h2>Ibikubiye muri iyi gahunda</h2>
      <p>Abanyeshuri bazatoranywa bazahabwa amahugurwa y’amezi atandatu kugeza kuri cumi n’abiri mu mashami atandukanye arimo gutunganya porogaramu za mudasobwa, gukora imishinga y’ubwubatsi bugezweho, ndetse no gucunga amakuru mu bigo by’imari.</p>
      <ul>
        <li>Amahugurwa atangirwa ku buntu ku banyeshuri barangije amashuri yisumbuye na kaminuza.</li>
        <li>Guhuza abarangije amahugurwa n’ibigo bitanga akazi ndetse n’imenyerezamwuga (Internships).</li>
        <li>Inkunga nto yo gutangiza imishinga y’urubyiruko rwahize abandi mu guhanga udushya.</li>
      </ul>
      <p>Abashaka kwiyandikisha basabwa gusura imbuga zemewe z’uturere n’ikigo gishinzwe ubumenyi ngiro mbere y’uko ukwezi gutaha kurangira.</p>
    `,
    imageUrl: STATIC_ASSETS.rwandaEducationBanner,
    imageCaption: 'Abanyeshuri mu mahugurwa y’ikoranabuhanga i Kigali.',
    publishedAt: '2026-11-11T10:15:00.000Z',
    category: 'Updates',
    language: 'Kinyarwanda',
    status: 'published',
    author: 'Claudine Uwimana',
    featured: true,
    views: 980,
    tags: ['Urubyiruko', 'Ikoranabuhanga', 'Amahugurwa', 'Uburezi'],
    seoTitle: 'Gahunda nshya y’ubumenyi ngiro n’ikoranabuhanga mu rubyiruko rw’u Rwanda',
    seoDescription:
      'Abanyeshuri barenga 15,000 bazungukira muri gahunda nshya y’amahugurwa y’ubumenyi ngiro n’ikoranabuhanga mu Rwanda.',
    relatedArticleIds: ['demo-news-1', 'demo-news-4'],
  },
  {
    id: 'demo-news-3',
    headline: 'Rwanda Export Revenue Climbs 18% Driven by Specialty Coffee, Horticulture, and Services',
    subtitle:
      'Digital logistics corridors and regional trade agreements continue to boost non-traditional export performance.',
    slug: 'rwanda-export-revenue-climbs-18-percent-specialty-coffee-services',
    summary:
      'Latest national trade statistics highlight strong growth across value-added agricultural exports, cross-border digital services, and MICE tourism.',
    content: `
      <p>Rwanda’s external trade performance posted an <strong>18% year-on-year expansion</strong> during the third quarter, fueled by higher global demand for Rwandan specialty coffee, macadamia, fresh horticulture, and regional business services.</p>
      <h2>Key Growth Drivers</h2>
      <p>Exporters credited streamlined digital customs clearance and improved cold-chain warehousing near Kigali International Airport for cutting transit delays and preserving produce quality for European and Middle Eastern buyers.</p>
      <ul>
        <li><strong>Agribusiness Value Addition:</strong> Roasted packaged coffee exports grew 24% compared to the same period last year.</li>
        <li><strong>ICT &amp; BPO Services:</strong> Cross-border software and outsourcing firms expanded headcount across Kigali.</li>
        <li><strong>SME Export Readiness:</strong> Over 340 small and medium enterprises joined export financing and quality certification programs.</li>
      </ul>
      <p>Economists project sustained momentum into 2027 as regional infrastructure projects reduce transport costs along the Northern and Central Corridors.</p>
    `,
    imageUrl: STATIC_ASSETS.rwandaInfrastructure,
    imageCaption: 'Modern transport and logistics infrastructure supporting regional trade.',
    publishedAt: '2026-11-09T09:00:00.000Z',
    category: 'Economy',
    language: 'English',
    status: 'published',
    author: 'Eric Nshimiyimana',
    featured: false,
    views: 745,
    tags: ['Economy', 'Exports', 'Trade', 'Agribusiness'],
    seoTitle: 'Rwanda Export Revenue Climbs 18% Across Agriculture and Services',
    seoDescription:
      'Strong growth in specialty coffee, horticulture, and digital services lifts Rwanda export earnings by 18%.',
    relatedArticleIds: ['demo-news-1', 'demo-news-5'],
  },
  {
    id: 'demo-news-4',
    headline: 'Kaminuza y’u Rwanda n’abafatanyabikorwa batangije buruse 200 z’icyiciro cya gatatu (Master’s)',
    subtitle: 'Izi buruse zibanda ku buhinzi bugezweho, ubuvuzi, n’ikoranabuhanga mu makuru.',
    slug: 'kaminuza-yu-rwanda-yatangije-buruse-200-za-masters',
    summary:
      'Abanyeshuri b’Abanyarwanda n’abo mu karere batsinze neza icyiciro cya kabiri cya kaminuza bahawe amahirwe yo gusaba buruse zishyura amafaranga y’ishuri n’imibereho.',
    content: `
      <p><strong>HUYE / KIGALI</strong> — Kaminuza y’u Rwanda ku bufatanye n’ibigo mpuzamahanga byatangaje itangwa rya buruse 200 ku banyeshuri bifuza kwiga icyiciro cya gatatu cya kaminuza (Master’s) mu mwaka w’amashuri wa 2026–2027.</p>
      <h2>Ibisabwa kugira ngo wemererwe</h2>
      <ul>
        <li>Kuba ufite impamyabumenyi y’icyiciro cya kabiri cya kaminuza (Bachelor’s Degree) n’amanota meza (Second Class Upper Division cyangwa hejuru).</li>
        <li>Kuba ugaragaza umushinga w’ubushakashatsi ufitiye akamaro iterambere ry’igihugu.</li>
        <li>Kuba wujuje inyandiko zose zisabwa mbere y’itariki ntarengwa yo gusaba.</li>
      </ul>
      <p>Izi buruse zizishyura amafaranga yose y’ishuri, ay’icumbi, ndetse n’ubufasha bw’ubushakashatsi ku banyeshuri bazatoranywa.</p>
    `,
    imageUrl: STATIC_ASSETS.rwandaGraduation,
    imageCaption: 'Abanyeshuri barangije amashuri makuru mu birori byo gutanga impamyabumenyi.',
    publishedAt: '2026-11-07T14:20:00.000Z',
    category: 'News',
    language: 'Kinyarwanda',
    status: 'published',
    author: 'Marie Claire Mukamana',
    featured: false,
    views: 1520,
    tags: ['Buruse', 'Kaminuza y’u Rwanda', 'Masters', 'Uburezi'],
    seoTitle: 'Buruse 200 za Master’s muri Kaminuza y’u Rwanda 2026-2027',
    seoDescription:
      'Sobanukirwa ibisabwa n’amashami arimo buruse 200 z’icyiciro cya gatatu muri Kaminuza y’u Rwanda.',
    relatedArticleIds: ['demo-news-2', 'demo-news-1'],
  },
  {
    id: 'demo-news-5',
    headline: 'National Digital Public Services Portal Surpasses 5 Million Verified Transactions',
    subtitle: 'Expanded mobile access and streamlined e-government workflows save citizens millions of hours annually.',
    slug: 'national-digital-public-services-portal-surpasses-5-million-transactions',
    summary:
      'Citizens and businesses across all 30 districts are increasingly adopting online public portals for civil documents, business registration, and procurement bids.',
    content: `
      <p>Rwanda’s integrated e-government infrastructure reached a major milestone this week after crossing <strong>5 million verified digital transactions</strong> in the current fiscal year, reflecting near-universal adoption of paperless citizen services.</p>
      <h2>Key Platform Improvements</h2>
      <p>Recent engineering upgrades reduced document turnaround times by 60% and introduced multilingual mobile workflows accessible even on low-bandwidth connections across rural sectors.</p>
      <ul>
        <li>Instant verification of academic, civil, and business registration certificates.</li>
        <li>Unified e-procurement bidding for domestic SMEs and international contractors.</li>
        <li>24/7 citizen support centers across every district.</li>
      </ul>
    `,
    imageUrl: STATIC_ASSETS.rwandaNewsKagame,
    imageCaption: 'Digital transformation initiatives continue expanding access to public services.',
    publishedAt: '2026-11-05T11:00:00.000Z',
    category: 'Business',
    language: 'English',
    status: 'published',
    author: 'Patrick Mugisha',
    featured: false,
    views: 630,
    tags: ['E-Government', 'Digital Rwanda', 'Public Services'],
    seoTitle: 'Digital Public Services Portal Surpasses 5 Million Transactions',
    seoDescription:
      'Rwanda e-government portal surpasses 5 million verified transactions across all 30 districts.',
    relatedArticleIds: ['demo-news-1', 'demo-news-3'],
  },
];

const DEMO_OPPORTUNITIES: Opportunity[] = [
  // --- JOBS (4) ---
  {
    id: 'demo-job-1',
    title: 'Senior Full-Stack Software Engineer',
    slug: 'senior-full-stack-software-engineer-rdb-kigali',
    organization: 'Rwanda Development Board (RDB)',
    coverImageUrl: STATIC_ASSETS.kigaliPanoramaHero,
    location: 'Kigali, Rwanda',
    deadline: '2027-03-31',
    publishedAt: '2026-11-12T09:00:00.000Z',
    category: 'Jobs',
    subCategory: 'Technology & ICT',
    type: 'Full-Time',
    experienceRequired: '3+ Years',
    educationRequired: 'Bachelor’s Degree in Computer Science, Software Engineering, or related field',
    salary: 'Competitive + Medical & Benefits',
    summary:
      'Rwanda Development Board (RDB) is seeking an experienced Full-Stack Software Engineer to architect and scale digital investor and business registration platforms.',
    description:
      '<p>Join Rwanda Development Board’s Digital Transformation Directorate to design, build, and maintain high-availability web platforms serving investors, entrepreneurs, and public institutions across Rwanda.</p><p>You will collaborate closely with product designers, cybersecurity specialists, and cloud engineers to deliver fast, accessible, citizen-centric digital services.</p>',
    responsibilities:
      '<ul><li>Design and implement scalable TypeScript/React frontends and Node.js/REST APIs.</li><li>Ensure strict data security, automated test coverage, and clean CI/CD deployments.</li><li>Optimize database queries and cloud workloads for low-latency access nationwide.</li><li>Mentor junior engineers and participate in architecture code reviews.</li></ul>',
    requirements:
      '<ul><li>Bachelor’s degree in Computer Science, Software Engineering, or equivalent experience.</li><li>Minimum 3 years building production web applications with React, TypeScript, and Node.js.</li><li>Solid understanding of relational/NoSQL databases, REST APIs, and authentication security.</li><li>Strong problem-solving skills and fluency in English (Kinyarwanda or French is an asset).</li></ul>',
    skills:
      '<ul><li>React &amp; TypeScript</li><li>Node.js &amp; Express</li><li>PostgreSQL / Firestore</li><li>Cloud Architecture &amp; Git</li></ul>',
    benefits:
      '<ul><li>Comprehensive medical insurance for employee and dependents.</li><li>Annual professional certification &amp; conference allowance.</li><li>Modern collaborative office in Kigali with hybrid flexibility.</li></ul>',
    requiredDocuments:
      '<ul><li>Updated CV (maximum 3 pages)</li><li>Motivation letter addressed to Chief Digital Officer</li><li>Certified copies of degree certificates</li><li>National ID or Passport copy</li></ul>',
    applicationInstructions:
      '<p>Interested and qualified candidates should submit their application online via the official recruitment portal before the closing date. Only shortlisted applicants will be contacted for technical assessments.</p>',
    applyUrl: 'https://rdb.rw/careers',
    applyEmail: 'careers@rdb.rw',
    status: 'active',
    views: 540,
    clicks: 128,
    createdAt: '2026-11-12T09:00:00.000Z',
    featured: true,
    relatedOpportunityIds: ['demo-job-2', 'demo-job-3'],
    seoTitle: 'Senior Full-Stack Software Engineer at RDB | Rwanda Opportunities',
    seoDescription:
      'Apply for Senior Full-Stack Software Engineer at Rwanda Development Board (RDB) in Kigali.',
  },
  {
    id: 'demo-job-2',
    title: 'Monitoring, Evaluation & Learning (MEL) Specialist',
    slug: 'monitoring-evaluation-learning-specialist-unicef-rwanda',
    organization: 'UNICEF Rwanda',
    coverImageUrl: STATIC_ASSETS.rwandaEducationBanner,
    location: 'Kigali, Rwanda',
    deadline: '2027-04-15',
    publishedAt: '2026-11-10T10:30:00.000Z',
    category: 'Jobs',
    subCategory: 'NGO & Development',
    type: 'Contract',
    experienceRequired: '4+ Years',
    educationRequired: 'Master’s Degree in Statistics, Economics, Public Policy, or Development Studies',
    salary: 'UN NO-B / Competitive Package',
    summary:
      'Lead program data collection, impact evaluations, and district-level reporting for youth education and child nutrition programs across Rwanda.',
    description:
      '<p>UNICEF Rwanda is looking for a detail-oriented Monitoring, Evaluation &amp; Learning Specialist to strengthen evidence-based program delivery across all 30 districts.</p>',
    responsibilities:
      '<ul><li>Design results frameworks, baseline surveys, and real-time KPI dashboards.</li><li>Coordinate field data verification with district education and health teams.</li><li>Author quarterly donor impact reports and policy briefs.</li></ul>',
    requirements:
      '<ul><li>Master’s degree in Statistics, Public Policy, Economics, or related field.</li><li>At least 4 years of MEL experience in international NGOs or UN agencies.</li><li>Proficiency in R, Python, SPSS, or Power BI.</li></ul>',
    requiredDocuments:
      '<ul><li>P11 Form or Detailed CV</li><li>Cover Letter</li><li>Academic Transcripts</li></ul>',
    applicationInstructions:
      '<p>Submit your application electronically through the UNICEF Careers portal. Female candidates and persons with disabilities are strongly encouraged to apply.</p>',
    applyUrl: 'https://jobs.unicef.org',
    applyEmail: 'kigalihr@unicef.org',
    status: 'active',
    views: 410,
    clicks: 95,
    createdAt: '2026-11-10T10:30:00.000Z',
    featured: false,
    relatedOpportunityIds: ['demo-job-1', 'demo-job-4'],
    seoTitle: 'MEL Specialist at UNICEF Rwanda | Rwanda Opportunities',
    seoDescription:
      'Apply for the Monitoring, Evaluation & Learning Specialist opening at UNICEF Rwanda in Kigali.',
  },
  {
    id: 'demo-job-3',
    title: 'Data Analytics & Business Intelligence Officer',
    slug: 'data-analytics-business-intelligence-officer-bk-group',
    organization: 'Bank of Kigali Plc',
    coverImageUrl: STATIC_ASSETS.rwandaInfrastructure,
    location: 'Kigali, Rwanda',
    deadline: '2027-04-20',
    publishedAt: '2026-11-08T08:00:00.000Z',
    category: 'Jobs',
    subCategory: 'Technology & ICT',
    type: 'Full-Time',
    experienceRequired: '2+ Years',
    educationRequired: 'Bachelor’s Degree in Data Science, Mathematics, Finance, or Computer Science',
    salary: 'Competitive Banking Package',
    summary:
      'Transform retail and SME banking datasets into actionable commercial insights, credit scoring models, and executive dashboards.',
    description:
      '<p>Bank of Kigali Plc is expanding its Enterprise Data &amp; Analytics unit and seeks a driven Data Analytics Officer to build automated BI dashboards and customer segmentation models.</p>',
    responsibilities:
      '<ul><li>Build and maintain SQL data pipelines and Power BI / Tableau dashboards.</li><li>Analyze digital banking adoption trends across mobile and web channels.</li><li>Partner with risk and product teams on predictive analytics initiatives.</li></ul>',
    requirements:
      '<ul><li>Bachelor’s degree in a quantitative field.</li><li>Strong SQL, Python, and data visualization skills.</li><li>2+ years experience in financial services or telecom analytics.</li></ul>',
    applicationInstructions:
      '<p>Apply directly via the Bank of Kigali Careers portal with your CV and academic credentials.</p>',
    applyUrl: 'https://bk.rw/careers',
    status: 'active',
    views: 385,
    clicks: 82,
    createdAt: '2026-11-08T08:00:00.000Z',
    featured: true,
    relatedOpportunityIds: ['demo-job-1', 'demo-job-4'],
    seoTitle: 'Data Analytics Officer at Bank of Kigali Plc | Rwanda Opportunities',
    seoDescription:
      'Join Bank of Kigali Plc as a Data Analytics & Business Intelligence Officer in Kigali.',
  },
  {
    id: 'demo-job-4',
    title: 'Public Procurement & Contract Management Specialist',
    slug: 'public-procurement-contract-management-specialist-rppa',
    organization: 'Rwanda Public Procurement Authority (RPPA)',
    coverImageUrl: STATIC_ASSETS.rwandaNewsKagame,
    location: 'Kigali, Rwanda',
    deadline: '2027-03-25',
    publishedAt: '2026-11-06T07:30:00.000Z',
    category: 'Jobs',
    subCategory: 'Government',
    type: 'Permanent',
    experienceRequired: '3+ Years',
    educationRequired: 'Bachelor’s Degree in Procurement, Law, Economics, or Business Administration',
    salary: 'Public Service Grade III',
    summary:
      'Oversee compliance audits, e-procurement vendor onboarding, and contract execution across public ministries and districts.',
    description:
      '<p>The Rwanda Public Procurement Authority invites qualified Rwandan professionals to apply for the position of Public Procurement &amp; Contract Management Specialist.</p>',
    responsibilities:
      '<ul><li>Review tender specifications for legal and technical compliance under national procurement law.</li><li>Conduct capacity-building clinics for district procurement officers and SMEs.</li><li>Monitor contract milestones via the national Umucyo e-procurement portal.</li></ul>',
    requirements:
      '<ul><li>Bachelor’s degree in Procurement, Law, Management, or Economics (CIPS certification is an advantage).</li><li>Minimum 3 years working with public tenders or supply chain compliance.</li></ul>',
    applicationInstructions:
      '<p>Submit applications through the official MIFOTRA e-recruitment platform before the deadline.</p>',
    applyUrl: 'https://recruitment.mifotra.gov.rw',
    status: 'active',
    views: 295,
    clicks: 64,
    createdAt: '2026-11-06T07:30:00.000Z',
    featured: false,
    relatedOpportunityIds: ['demo-job-1', 'demo-ten-1'],
    seoTitle: 'Public Procurement Specialist at RPPA | Rwanda Opportunities',
    seoDescription:
      'Public service career opening for Public Procurement & Contract Management Specialist in Kigali.',
  },
  {
    id: 'demo-job-5',
    title: 'Remote Senior Frontend & Accessibility Engineer',
    slug: 'remote-senior-frontend-accessibility-engineer-kigali-digital',
    organization: 'Kigali Digital Labs',
    coverImageUrl: STATIC_ASSETS.kigaliPanoramaHero,
    location: 'Remote (Rwanda / Global)',
    deadline: '2027-04-30',
    publishedAt: '2026-11-14T08:00:00.000Z',
    category: 'Jobs',
    subCategory: 'Remote Jobs',
    type: 'Remote',
    experienceRequired: '3+ Years',
    educationRequired: 'Bachelor’s Degree in Computer Science, Software Engineering, or equivalent experience',
    salary: '$2,500 – $3,800 / Month (USD)',
    summary:
      'Work 100% remotely from anywhere in Rwanda building fast, WCAG-accessible React & TypeScript web platforms for regional fintech and public-service partners.',
    description:
      '<p>Kigali Digital Labs is hiring a fully remote Senior Frontend &amp; Accessibility Engineer to lead design-system engineering and performance optimization across distributed product squads.</p><p>You will work asynchronously with engineering peers in Kigali, Nairobi, and Europe with flexible hours and a dedicated home-office equipment stipend.</p>',
    responsibilities:
      '<ul><li>Architect responsive React, TypeScript, and Tailwind CSS interfaces optimized for low-bandwidth mobile networks.</li><li>Conduct WCAG 2.1 AA accessibility audits and automated UI testing across major browsers.</li><li>Collaborate asynchronously in sprint planning, pull-request reviews, and technical documentation.</li></ul>',
    requirements:
      '<ul><li>3+ years of production frontend engineering experience with React and TypeScript.</li><li>Proven track record shipping accessible, mobile-first web applications.</li><li>Reliable home fiber or 4G connectivity and strong written English communication.</li></ul>',
    skills:
      '<ul><li>React 19 &amp; TypeScript</li><li>Tailwind CSS &amp; Web Accessibility</li><li>REST / GraphQL APIs</li><li>Git &amp; Automated Testing</li></ul>',
    benefits:
      '<ul><li>100% remote flexibility anywhere in Rwanda with co-working hub pass in Kigali if desired.</li><li>Annual laptop, internet allowance, and private health insurance.</li></ul>',
    applicationInstructions:
      '<p>Submit your CV along with your GitHub profile or portfolio of live React applications via the official careers link.</p>',
    applyUrl: 'https://rwandaopportunities.com/jobs',
    applyEmail: 'talent@kigalidigitallabs.rw',
    status: 'active',
    views: 412,
    clicks: 109,
    createdAt: '2026-11-14T08:00:00.000Z',
    featured: true,
    relatedOpportunityIds: ['demo-job-1', 'demo-job-3'],
    seoTitle: 'Remote Senior Frontend & Accessibility Engineer | Rwanda Opportunities',
    seoDescription:
      'Apply for a 100% remote Senior Frontend & Accessibility Engineer role open to candidates in Rwanda.',
  },

  // --- SCHOLARSHIPS (4) ---
  {
    id: 'demo-sch-1',
    title: 'Carnegie Mellon University Africa – Master’s in Engineering & AI Scholarship',
    slug: 'cmu-africa-masters-engineering-ai-scholarship-2027',
    organization: 'Carnegie Mellon University Africa',
    institution: 'Carnegie Mellon University Africa',
    country: 'Rwanda (Kigali)',
    scholarshipType: 'Full Tuition + Living Stipend',
    coverImageUrl: STATIC_ASSETS.rwandaGraduation,
    location: 'Kigali Innovation City, Rwanda',
    deadline: '2027-05-15',
    publishedAt: '2026-11-13T08:00:00.000Z',
    category: 'Scholarships',
    subCategory: 'Master’s & PhD',
    type: 'Full Scholarship',
    educationRequired: 'Bachelor’s Degree in Engineering, Computer Science, IT, or Mathematics',
    salary: 'Full Tuition + Monthly Stipend + Health Insurance',
    summary:
      'Fully funded graduate scholarships for African students pursuing Master of Science degrees in Electrical & Computer Engineering, Information Technology, or Engineering Artificial Intelligence in Kigali.',
    description:
      '<p>Carnegie Mellon University Africa (CMU-Africa) offers generous need- and merit-based financial aid packages, including full Mastercard Foundation Scholars Program awards, for outstanding applicants across Rwanda and Africa.</p>',
    requirements:
      '<ul><li>Completed or final-year Bachelor’s degree in STEM with strong academic standing.</li><li>Demonstrated leadership commitment to Africa’s technological transformation.</li><li>Proficiency in English.</li></ul>',
    requiredDocuments:
      '<ul><li>Official University Transcripts</li><li>Statement of Purpose (SOP)</li><li>Two Academic or Professional Recommendation Letters</li><li>Updated Resume / CV</li></ul>',
    applicationInstructions:
      '<p>Complete the online graduate application on the CMU-Africa admissions portal. Eligible admitted candidates are automatically considered for financial aid and Mastercard Foundation fellowships.</p>',
    applyUrl: 'https://www.africa.engineering.cmu.edu/admissions',
    status: 'active',
    views: 890,
    clicks: 310,
    createdAt: '2026-11-13T08:00:00.000Z',
    featured: true,
    relatedOpportunityIds: ['demo-sch-2', 'demo-sch-3'],
    seoTitle: 'CMU-Africa Master’s in Engineering & AI Scholarship 2027',
    seoDescription:
      'Apply for fully funded Master’s scholarships in Engineering, IT, and AI at Carnegie Mellon University Africa in Kigali.',
  },
  {
    id: 'demo-sch-2',
    title: 'UK Chevening Government Scholarships for Rwandan Leaders',
    slug: 'uk-chevening-scholarships-rwanda-2027',
    organization: 'UK Foreign, Commonwealth & Development Office',
    institution: 'Accredited UK Universities',
    country: 'United Kingdom',
    scholarshipType: 'Fully Funded (Tuition, Flights & Stipend)',
    coverImageUrl: STATIC_ASSETS.rwandaEducationBanner,
    location: 'United Kingdom (Open to Rwandans)',
    deadline: '2027-04-30',
    publishedAt: '2026-11-11T09:30:00.000Z',
    category: 'Scholarships',
    subCategory: 'Master’s & PhD',
    type: 'International Fellowship',
    experienceRequired: '2+ Years Work Experience',
    educationRequired: 'Bachelor’s Degree (Upper Second Class or equivalent)',
    salary: '100% Tuition + Return Airfare + Monthly Living Allowance',
    summary:
      'Chevening enables emerging Rwandan leaders with strong academic backgrounds and work experience to pursue a one-year Master’s degree at any UK university.',
    description:
      '<p>Funded by the UK government, Chevening Scholarships support future decision-makers in Rwanda across governance, climate policy, technology, public health, and economic development.</p>',
    requirements:
      '<ul><li>Be a citizen of Rwanda and intend to return for at least two years post-study.</li><li>Hold an undergraduate degree qualifying for UK postgraduate entry.</li><li>Have at least 2,800 hours (2 years) of work, internship, or volunteer experience.</li></ul>',
    requiredDocuments:
      '<ul><li>Degree Certificate &amp; Transcripts</li><li>Two Reference Letters</li><li>Three UK University Course Choices</li><li>Valid Passport</li></ul>',
    applicationInstructions:
      '<p>Submit your application via the official Chevening online portal and select Rwanda as your home country.</p>',
    applyUrl: 'https://www.chevening.org/apply',
    status: 'active',
    views: 760,
    clicks: 245,
    createdAt: '2026-11-11T09:30:00.000Z',
    featured: true,
    relatedOpportunityIds: ['demo-sch-1', 'demo-sch-4'],
    seoTitle: 'UK Chevening Scholarships for Rwanda | Rwanda Opportunities',
    seoDescription:
      'Fully funded one-year UK Master’s scholarships for Rwandan professionals and emerging leaders.',
  },
  {
    id: 'demo-sch-3',
    title: 'Mastercard Foundation Scholars Program – University of Rwanda',
    slug: 'mastercard-foundation-scholars-program-university-of-rwanda',
    organization: 'University of Rwanda & Mastercard Foundation',
    institution: 'University of Rwanda',
    country: 'Rwanda',
    scholarshipType: 'Full Tuition, Accommodation, Laptop & Stipend',
    coverImageUrl: STATIC_ASSETS.rwandaGraduation,
    location: 'Kigali & Huye, Rwanda',
    deadline: '2027-05-01',
    publishedAt: '2026-11-09T11:00:00.000Z',
    category: 'Scholarships',
    subCategory: 'Undergraduate',
    type: 'Full Scholarship',
    educationRequired: 'Completed Senior 6 (A-Level) National Examinations with High Aggregate',
    salary: 'Full Tuition + Housing + Learning Materials + Stipend',
    summary:
      'Comprehensive undergraduate scholarships empowering talented young Rwandans—especially young women, refugees, and youth from underserved communities—to study STEM and health sciences.',
    description:
      '<p>The Mastercard Foundation Scholars Program at the University of Rwanda provides holistic financial, academic, and leadership mentorship support for first-time undergraduate students.</p>',
    requirements:
      '<ul><li>Rwandan citizen, refugee, or displaced youth residing in Rwanda.</li><li>Demonstrated financial need and strong academic performance in S6 national exams.</li><li>Track record of community service or leadership.</li></ul>',
    requiredDocuments:
      '<ul><li>National Exam Result Slip / Certificate</li><li>National ID or Refugee Card</li><li>Recommendation from School Principal or Local Leader</li></ul>',
    applicationInstructions:
      '<p>Download or complete the Scholars Program application form through the University of Rwanda scholarship portal after submitting your university admission choice.</p>',
    applyUrl: 'https://ur.ac.rw',
    status: 'active',
    views: 690,
    clicks: 215,
    createdAt: '2026-11-09T11:00:00.000Z',
    featured: false,
    relatedOpportunityIds: ['demo-sch-1', 'demo-sch-4'],
    seoTitle: 'Mastercard Foundation Scholars Program at University of Rwanda',
    seoDescription:
      'Full undergraduate scholarships at University of Rwanda covering tuition, housing, and living stipend.',
  },
  {
    id: 'demo-sch-4',
    title: 'DAAD In-Country / In-Region Postgraduate Scholarships (East Africa)',
    slug: 'daad-in-region-postgraduate-scholarships-east-africa',
    organization: 'German Academic Exchange Service (DAAD)',
    institution: 'EAC Partner Centers of Excellence',
    country: 'Rwanda / Germany / EAC',
    scholarshipType: 'Tuition + Monthly Stipend + Research Grant',
    coverImageUrl: STATIC_ASSETS.rwandaEducationBanner,
    location: 'Kigali / Regional East Africa',
    deadline: '2027-04-10',
    publishedAt: '2026-11-04T08:45:00.000Z',
    category: 'Scholarships',
    subCategory: 'Master’s & PhD',
    type: 'Research Grant',
    educationRequired: 'Bachelor’s or Master’s Degree in Agriculture, Water Resources, or Energy',
    salary: 'Tuition + €450–€650 Monthly Stipend + Travel Allowance',
    summary:
      'DAAD supports future university lecturers and researchers in Rwanda pursuing Master’s and PhD studies in sustainable agriculture, water engineering, and renewable energy.',
    description:
      '<p>DAAD In-Region Scholarships aim to strengthen higher education and research capacity across East Africa by funding top Master’s and PhD scholars.</p>',
    requirements:
      '<ul><li>First-class or upper second-class degree completed within the last 6 years.</li><li>Research proposal aligned with climate, food security, or engineering priorities.</li></ul>',
    applicationInstructions:
      '<p>Submit applications simultaneously via the DAAD Portal and the host center of excellence.</p>',
    applyUrl: 'https://www.daad.de/en',
    status: 'active',
    views: 420,
    clicks: 118,
    createdAt: '2026-11-04T08:45:00.000Z',
    featured: false,
    relatedOpportunityIds: ['demo-sch-1', 'demo-sch-2'],
    seoTitle: 'DAAD In-Region Postgraduate Scholarships | Rwanda Opportunities',
    seoDescription:
      'Master’s and PhD research scholarships in Rwanda and East Africa funded by DAAD.',
  },

  // --- TENDERS (3) ---
  {
    id: 'demo-ten-1',
    title: 'Supply, Installation & Maintenance of Solar-Powered Smart Street Lighting Systems',
    slug: 'tender-solar-powered-smart-street-lighting-kigali-districts',
    organization: 'Ministry of Infrastructure (MININFRA)',
    issuingOrg: 'Ministry of Infrastructure (MININFRA)',
    tenderRef: '045/W/NCB/2026-2027/MININFRA',
    coverImageUrl: STATIC_ASSETS.rwandaInfrastructure,
    location: 'Kigali & Secondary Cities, Rwanda',
    deadline: '2027-03-28',
    publishedAt: '2026-11-12T07:00:00.000Z',
    category: 'Tenders',
    subCategory: 'Construction & Works',
    type: 'National Competitive Bidding',
    summary:
      'MININFRA invites qualified electrical and renewable energy contractors to bid for the supply and installation of 1,800 solar smart street lighting poles across secondary city corridors.',
    description:
      '<p>The Ministry of Infrastructure has allocated funds toward improving urban road safety and clean energy efficiency through smart LED solar street lighting across designated district hubs.</p>',
    requirements:
      '<ul><li>Valid RDB Business Registration Certificate and RSSB/RRA Tax Clearance Certificates.</li><li>Minimum 3 completed solar or public lighting contracts of similar scope within the past 5 years.</li><li>Bid security of 2% of total bid value from an accredited Rwandan bank or insurer.</li></ul>',
    requiredDocuments:
      '<ul><li>Technical Proposal &amp; Equipment Datasheets</li><li>Financial Bid Schedule</li><li>RRA &amp; RSSB Compliance Certificates</li><li>Proof of Bid Security</li></ul>',
    submissionInstructions:
      '<p>Complete tender documents may be obtained and submitted exclusively via the Rwanda e-Procurement System (Umucyo) prior to 10:00 AM CAT on the deadline date. Electronic bids will be opened automatically on the same day at 10:30 AM CAT.</p>',
    applicationInstructions:
      '<p>Log into the Umucyo e-procurement portal using your registered vendor certificate to download the full Bill of Quantities and submit your bid.</p>',
    applyUrl: 'https://www.umucyo.gov.rw',
    downloadUrl: 'https://www.umucyo.gov.rw',
    contactInfo: 'procurement@mininfra.gov.rw | +250 788 300 100',
    status: 'active',
    views: 330,
    clicks: 87,
    createdAt: '2026-11-12T07:00:00.000Z',
    featured: true,
    relatedOpportunityIds: ['demo-ten-2', 'demo-ten-3'],
    seoTitle: 'MININFRA Tender: Solar Smart Street Lighting | Rwanda Opportunities',
    seoDescription:
      'National competitive bidding tender by MININFRA for solar-powered smart street lighting systems in Rwanda.',
  },
  {
    id: 'demo-ten-2',
    title: 'Consultancy Services for Cloud Cybersecurity Audit & ISO 27001 Readiness',
    slug: 'tender-consultancy-cloud-cybersecurity-audit-risa',
    organization: 'Rwanda Information Society Authority (RISA)',
    issuingOrg: 'Rwanda Information Society Authority (RISA)',
    tenderRef: '018/S/RFP/2026-2027/RISA',
    coverImageUrl: STATIC_ASSETS.kigaliPanoramaHero,
    location: 'Kigali, Rwanda',
    deadline: '2027-04-08',
    publishedAt: '2026-11-09T09:15:00.000Z',
    category: 'Tenders',
    subCategory: 'ICT & Consulting',
    type: 'Request for Proposals (RFP)',
    summary:
      'RISA seeks an accredited cybersecurity consultancy firm to conduct penetration testing, cloud architecture review, and ISO/IEC 27001 compliance readiness across key public portals.',
    description:
      '<p>As part of Rwanda’s national cybersecurity resilience framework, RISA is commissioning an independent technical audit and certification readiness engagement.</p>',
    requirements:
      '<ul><li>Certified Lead Auditors (ISO/IEC 27001, CISSP, or CISA) on the proposed engagement team.</li><li>Demonstrated experience auditing government or financial sector cloud workloads.</li></ul>',
    submissionInstructions:
      '<p>Technical and financial proposals must be uploaded separately through Umucyo before the deadline.</p>',
    applyUrl: 'https://www.umucyo.gov.rw',
    downloadUrl: 'https://www.umucyo.gov.rw',
    contactInfo: 'tenders@risa.gov.rw',
    status: 'active',
    views: 275,
    clicks: 69,
    createdAt: '2026-11-09T09:15:00.000Z',
    featured: false,
    relatedOpportunityIds: ['demo-ten-1', 'demo-ten-3'],
    seoTitle: 'RISA RFP: Cloud Cybersecurity Audit Consultancy | Rwanda Opportunities',
    seoDescription:
      'Request for proposals from RISA for cloud cybersecurity audit and ISO 27001 readiness consultancy.',
  },
  {
    id: 'demo-ten-3',
    title: 'Supply of Diagnostic Laboratory Reagents & Cold-Chain Storage Equipment',
    slug: 'tender-supply-diagnostic-laboratory-reagents-rbc',
    organization: 'Rwanda Biomedical Centre (RBC)',
    issuingOrg: 'Rwanda Biomedical Centre (RBC)',
    tenderRef: '092/G/ICB/2026-2027/RBC',
    coverImageUrl: STATIC_ASSETS.rwandaInfrastructure,
    location: 'Kigali & Provincial Hospitals, Rwanda',
    deadline: '2027-04-18',
    publishedAt: '2026-11-05T13:00:00.000Z',
    category: 'Tenders',
    subCategory: 'Construction & Works',
    type: 'International Competitive Bidding',
    summary:
      'Framework tender for supplying certified medical laboratory diagnostic kits and solar-ready medical refrigeration units to referral and district hospitals.',
    description:
      '<p>Rwanda Biomedical Centre invites sealed bids from eligible medical equipment manufacturers and authorized distributors for multi-lot supply and commissioning.</p>',
    requirements:
      '<ul><li>ISO 13485 quality management certification and Rwanda FDA product registration.</li><li>Manufacturer authorization letter for all quoted diagnostic devices.</li></ul>',
    submissionInstructions:
      '<p>Bids must be submitted via Umucyo alongside samples where specified in Section IV of the bidding document.</p>',
    applyUrl: 'https://www.umucyo.gov.rw',
    downloadUrl: 'https://www.umucyo.gov.rw',
    contactInfo: 'procurement@rbc.gov.rw',
    status: 'active',
    views: 210,
    clicks: 51,
    createdAt: '2026-11-05T13:00:00.000Z',
    featured: false,
    relatedOpportunityIds: ['demo-ten-1', 'demo-ten-2'],
    seoTitle: 'RBC Tender: Laboratory Reagents & Cold-Chain Equipment',
    seoDescription:
      'International competitive tender by Rwanda Biomedical Centre for laboratory reagents and cold-chain storage.',
  },

  // --- OTHERS: INTERNSHIPS, FELLOWSHIPS, GRANTS, WORKSHOPS (4) ---
  {
    id: 'demo-oth-1',
    title: 'Kigali Innovation City Paid Graduate Software & Product Internship',
    slug: 'kigali-innovation-city-paid-graduate-software-internship',
    organization: 'Kigali Innovation City Hub',
    coverImageUrl: STATIC_ASSETS.kigaliPanoramaHero,
    location: 'Kigali, Rwanda',
    deadline: '2027-03-30',
    publishedAt: '2026-11-12T10:00:00.000Z',
    category: 'Others',
    subCategory: 'Internships & Grants',
    type: 'Internship (6 Months)',
    experienceRequired: '0–1 Year (Recent Graduate)',
    educationRequired: 'Bachelor’s Degree or Final-Year Student in IT, Software, or Design',
    salary: '350,000 RWF / Month Stipend',
    summary:
      'Paid 6-month rotational internship placing recent Rwandan STEM graduates inside fast-growing fintech, healthtech, and AI startups in Kigali.',
    description:
      '<p>Gain hands-on production engineering, UI/UX design, and agile product management experience while receiving structured weekly mentorship from senior engineers.</p>',
    responsibilities:
      '<ul><li>Contribute to live frontend and backend features under senior engineering mentorship.</li><li>Participate in sprint planning, user testing, and bi-weekly demo days.</li></ul>',
    requirements:
      '<ul><li>Recent graduate (2024–2026) or final-year university student in Rwanda.</li><li>Portfolio, GitHub link, or class project demonstrating coding or design interest.</li></ul>',
    applicationInstructions:
      '<p>Submit your CV and GitHub/portfolio link using the online application portal.</p>',
    applyUrl: 'https://kic.rw/internships',
    status: 'active',
    views: 615,
    clicks: 194,
    createdAt: '2026-11-12T10:00:00.000Z',
    featured: true,
    relatedOpportunityIds: ['demo-oth-2', 'demo-job-1'],
    seoTitle: 'Paid Graduate Software Internship at Kigali Innovation City',
    seoDescription:
      'Apply for the 6-month paid software and product internship program at Kigali Innovation City.',
  },
  {
    id: 'demo-oth-2',
    title: 'Youth Agribusiness & Climate Resilience Innovation Grant (Up to $25,000)',
    slug: 'youth-agribusiness-climate-resilience-innovation-grant',
    organization: 'Rwanda Green Fund (FONERWA)',
    coverImageUrl: STATIC_ASSETS.rwandaInfrastructure,
    location: 'Nationwide, Rwanda',
    deadline: '2027-04-25',
    publishedAt: '2026-11-10T11:30:00.000Z',
    category: 'Others',
    subCategory: 'Internships & Grants',
    type: 'Seed Grant',
    salary: '$10,000 – $25,000 Equity-Free Grant',
    summary:
      'Equity-free catalytic grants for youth-led Rwandan enterprises scaling climate-smart irrigation, agro-processing, solar cold storage, or eco-packaging.',
    description:
      '<p>FONERWA’s Youth Green Window empowers young Rwandan entrepreneurs (ages 18–35) with catalytic non-repayable grant capital and technical business incubation.</p>',
    requirements:
      '<ul><li>Registered Rwandan SME or cooperative with at least 51% youth ownership.</li><li>Working prototype or early revenue traction demonstrating measurable climate impact.</li></ul>',
    applicationInstructions:
      '<p>Prepare a 5-page business concept note, 12-month budget, and RDB registration certificate and upload via the Green Fund portal.</p>',
    applyUrl: 'https://www.greenfund.rw',
    status: 'active',
    views: 520,
    clicks: 176,
    createdAt: '2026-11-10T11:30:00.000Z',
    featured: false,
    relatedOpportunityIds: ['demo-oth-1', 'demo-oth-3'],
    seoTitle: 'Youth Agribusiness & Climate Innovation Grant | Rwanda Opportunities',
    seoDescription:
      'Apply for up to $25,000 equity-free climate and agribusiness grants from Rwanda Green Fund.',
  },
  {
    id: 'demo-oth-3',
    title: 'East Africa Digital Policy & Governance Leadership Fellowship',
    slug: 'east-africa-digital-policy-governance-fellowship',
    organization: 'African Policy & Innovation Institute',
    coverImageUrl: STATIC_ASSETS.rwandaEducationBanner,
    location: 'Kigali / Hybrid',
    deadline: '2027-05-10',
    publishedAt: '2026-11-07T08:00:00.000Z',
    category: 'Others',
    subCategory: 'Internships & Grants',
    type: 'Fellowship',
    salary: 'Travel & Research Stipend Covered',
    summary:
      'A 12-week hybrid policy fellowship equipping Rwandan researchers, civil servants, and journalists to analyze AI governance and digital public infrastructure.',
    description:
      '<p>Fellows collaborate in interdisciplinary cohorts in Kigali and online to publish practical policy memos for East African regulators and tech leaders.</p>',
    requirements:
      '<ul><li>Mid-career professional, researcher, or graduate student with demonstrated interest in tech policy.</li><li>Strong analytical writing skills in English.</li></ul>',
    applyUrl: 'https://rwandaopportunities.com/opportunities',
    status: 'active',
    views: 280,
    clicks: 74,
    createdAt: '2026-11-07T08:00:00.000Z',
    featured: false,
    relatedOpportunityIds: ['demo-oth-1', 'demo-oth-4'],
    seoTitle: 'East Africa Digital Policy Leadership Fellowship | Rwanda Opportunities',
    seoDescription:
      'Join the 12-week East Africa Digital Policy & Governance Leadership Fellowship in Kigali.',
  },
  {
    id: 'demo-oth-4',
    title: 'Free Cloud Computing & Cybersecurity Career Bootcamp (Cohort 5)',
    slug: 'free-cloud-computing-cybersecurity-bootcamp-cohort-5',
    organization: 'Rwanda ICT Chamber Academy',
    coverImageUrl: STATIC_ASSETS.rwandaGraduation,
    location: 'Kigali & Musanze, Rwanda',
    deadline: '2027-04-05',
    publishedAt: '2026-11-03T12:00:00.000Z',
    category: 'Others',
    subCategory: 'Internships & Grants',
    type: 'Workshop & Training',
    salary: '100% Tuition Waived + Certification Exam Voucher',
    summary:
      'Intensive 8-week evening and weekend training preparing Rwandan job seekers for AWS Cloud Practitioner and CompTIA Security+ certifications.',
    description:
      '<p>Hands-on labs, mock interviews, and direct employer career fairs hosted by the ICT Chamber Academy for aspiring cloud and security specialists.</p>',
    requirements:
      '<ul><li>Basic computer literacy and commitment to attend 80% of live workshop sessions.</li><li>Laptop access during lab workshops.</li></ul>',
    applyUrl: 'https://ictchamber.rw',
    status: 'active',
    views: 490,
    clicks: 162,
    createdAt: '2026-11-03T12:00:00.000Z',
    featured: false,
    relatedOpportunityIds: ['demo-oth-1', 'demo-job-1'],
    seoTitle: 'Free Cloud Computing & Cybersecurity Bootcamp | Rwanda Opportunities',
    seoDescription:
      'Apply for Cohort 5 of the free Cloud Computing & Cybersecurity Career Bootcamp in Rwanda.',
  },
];

const DEMO_PAGES: DemoPageSeed[] = [
  {
    id: 'demo-page-about',
    title: 'About Rwanda Opportunities',
    slug: 'about',
    content: `
      <p><strong>Rwanda Opportunities</strong> is Rwanda’s trusted digital gateway connecting citizens, students, job seekers, researchers, and businesses with verified news, job vacancies, scholarships, public tenders, fellowships, and grants.</p>
      <h2>Our Mission</h2>
      <p>We bridge the information gap across all 30 districts of Rwanda and the diaspora by delivering timely Kinyarwanda and English reporting alongside structured, verified opportunities—with direct application links and zero hidden fees.</p>
      <h2>What We Publish</h2>
      <ul>
        <li><strong>Verified News:</strong> Timely reporting on Rwanda’s economy, education, infrastructure, and innovation ecosystem.</li>
        <li><strong>Jobs &amp; Careers:</strong> Public sector, private industry, NGO, and international vacancies.</li>
        <li><strong>Scholarships:</strong> Local and global undergraduate, Master’s, and PhD funding opportunities.</li>
        <li><strong>Tenders &amp; Grants:</strong> Transparent procurement notices, startup grants, fellowships, and capacity-building workshops.</li>
      </ul>
    `,
    imageUrl: STATIC_ASSETS.kigaliPanoramaHero,
    status: 'published',
    seoTitle: 'About Us | Rwanda Opportunities',
    seoDescription:
      'Learn about Rwanda Opportunities, our mission, and how we connect citizens with verified news, jobs, scholarships, and tenders.',
    isSystem: true,
  },
  {
    id: 'demo-page-privacy',
    title: 'Privacy Policy',
    slug: 'privacy',
    content: `
      <p>Your privacy is important to us at <strong>Rwanda Opportunities</strong>. This policy outlines how we collect, use, and safeguard information when you visit our portal.</p>
      <h2>Information We Collect</h2>
      <p>We only collect personal details that you voluntarily provide—such as your email address when subscribing to opportunity alerts or your name and inquiry details when submitting our Contact form.</p>
      <h2>How We Use Your Data</h2>
      <p>Submitted details are used strictly to send requested opportunity newsletters or respond to your support inquiries. We never sell, rent, or trade your personal information with third parties.</p>
      <h2>Questions or Data Requests</h2>
      <p>To unsubscribe from alerts or request data removal, please use our <a href="/contact">Contact page</a>.</p>
    `,
    status: 'published',
    seoTitle: 'Privacy Policy | Rwanda Opportunities',
    seoDescription: 'Read how Rwanda Opportunities collects, uses, and protects visitor information.',
    isSystem: true,
  },
  {
    id: 'demo-page-terms',
    title: 'Terms of Use',
    slug: 'terms',
    content: `
      <p>By accessing and using <strong>Rwanda Opportunities</strong>, you agree to comply with these Terms of Use.</p>
      <h2>Verification &amp; Official Applications</h2>
      <p>We strive to verify every job vacancy, scholarship, and procurement notice before publication. However, applicants should always review official deadlines, eligibility criteria, and submission procedures on the issuing institution’s official portal.</p>
      <h2>Zero Application Fees</h2>
      <p>Rwanda Opportunities never charges visitors to view job listings, scholarships, or news articles. Report any suspicious request for payment immediately via our Contact page.</p>
    `,
    status: 'published',
    seoTitle: 'Terms of Use | Rwanda Opportunities',
    seoDescription: 'Terms and conditions governing the use of Rwanda Opportunities.',
    isSystem: true,
  },
];

const DEMO_COMMENTS: ArticleComment[] = [
  {
    id: 'demo-comment-1',
    articleId: 'demo-news-1',
    authorName: 'Aline Mukeshimana',
    content:
      'This is inspiring news for STEM graduates in Kigali. Looking forward to the AI & Data Science apprenticeship announcements!',
    status: 'approved',
    createdAt: '2026-11-12T12:40:00.000Z',
  },
  {
    id: 'demo-comment-2',
    articleId: 'demo-news-1',
    authorName: 'Daniel Niyonzima',
    content:
      'Great coverage. Hopefully the startup acceleration fund will also support founders based in Musanze and Huye.',
    status: 'approved',
    createdAt: '2026-11-12T16:15:00.000Z',
  },
  {
    id: 'demo-comment-3',
    articleId: 'demo-news-2',
    authorName: 'Emmanuel Tuyishime',
    content:
      'Iyi gahunda y’ubumenyi ngiro izafasha urubyiruko rwinshi kubona akazi vuba. Murakoze kutugezaho aya makuru!',
    status: 'approved',
    createdAt: '2026-11-11T15:20:00.000Z',
  },
  {
    id: 'demo-comment-4',
    articleId: 'demo-news-4',
    authorName: 'Diane Uwase',
    content:
      'Ese abanyeshuri barangije umwaka ushize nabo bemerewe gusaba izi buruse za Master’s muri Kaminuza y’u Rwanda?',
    status: 'approved',
    createdAt: '2026-11-08T09:10:00.000Z',
  },
];

export const DEMO_CONTENT_SUMMARY: DemoContentSummary = {
  categories: DEMO_CATEGORIES.length,
  news: DEMO_NEWS.length,
  jobs: DEMO_OPPORTUNITIES.filter((o) => o.category === 'Jobs').length,
  scholarships: DEMO_OPPORTUNITIES.filter((o) => o.category === 'Scholarships').length,
  tenders: DEMO_OPPORTUNITIES.filter((o) => o.category === 'Tenders').length,
  others: DEMO_OPPORTUNITIES.filter((o) => o.category === 'Others').length,
  pages: DEMO_PAGES.length,
  comments: DEMO_COMMENTS.length,
  total:
    DEMO_CATEGORIES.length +
    DEMO_NEWS.length +
    DEMO_OPPORTUNITIES.length +
    DEMO_PAGES.length +
    DEMO_COMMENTS.length,
};

export const DEMO_CONTENT_CATALOG = {
  categories: DEMO_CATEGORIES,
  news: DEMO_NEWS,
  opportunities: DEMO_OPPORTUNITIES,
  pages: DEMO_PAGES,
  comments: DEMO_COMMENTS,
};

export function isDemoFallbackEnabled(settings?: { demoContentRemoved?: boolean } | null): boolean {
  if (settings?.demoContentRemoved === true) return false;
  if (typeof window !== 'undefined') {
    try {
      if (window.localStorage.getItem(DEMO_REMOVED_LOCAL_KEY) === '1') return false;
    } catch {
      // ignore storage errors
    }
  }
  return true;
}

export async function fetchIsDemoFallbackEnabled(): Promise<boolean> {
  if (typeof window !== 'undefined') {
    try {
      if (window.localStorage.getItem(DEMO_REMOVED_LOCAL_KEY) === '1') return false;
    } catch {
      // ignore
    }
  }
  try {
    const snap = await getDoc(doc(db, 'settings', 'global'));
    if (snap.exists() && snap.data()?.demoContentRemoved === true) {
      return false;
    }
  } catch {
    // ignore and keep fallback active
  }
  return true;
}

export function mergeWithDemoNews(items: NewsItem[], enabled: boolean): NewsItem[] {
  if (!enabled) return items;
  const seenIds = new Set(items.map((i) => i.id));
  const seenSlugs = new Set(items.map((i) => i.slug));
  const extras = DEMO_NEWS.filter((d) => !seenIds.has(d.id) && !seenSlugs.has(d.slug));
  return [...items, ...extras];
}

export function mergeWithDemoOpportunities(
  items: Opportunity[],
  enabled: boolean
): Opportunity[] {
  if (!enabled) return items;
  const seenIds = new Set(items.map((i) => i.id));
  const seenSlugs = new Set(items.map((i) => i.slug));
  const extras = DEMO_OPPORTUNITIES.filter((d) => !seenIds.has(d.id) && !seenSlugs.has(d.slug));
  return [...items, ...extras];
}

export function mergeWithDemoCategories(
  items: CategoryItem[],
  enabled: boolean
): CategoryItem[] {
  if (!enabled) return items;
  const seenIds = new Set(items.map((i) => i.id));
  const seenKeys = new Set(items.map((i) => `${i.module}:${i.slug}`));
  const extras = DEMO_CATEGORIES.filter(
    (d) => !seenIds.has(d.id) && !seenKeys.has(`${d.module}:${d.slug}`)
  );
  return [...items, ...extras];
}

export function mergeWithDemoComments(
  items: ArticleComment[],
  articleId: string,
  enabled: boolean
): ArticleComment[] {
  if (!enabled) return items;
  const seenIds = new Set(items.map((c) => c.id));
  const extras = DEMO_COMMENTS.filter((c) => c.articleId === articleId && !seenIds.has(c.id));
  return [...items, ...extras].sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || '')
  );
}

export async function getInstalledDemoCount(): Promise<number> {
  try {
    const [newsSnap, oppSnap, catSnap] = await Promise.all([
      getDocs(query(collection(db, 'news'), where('status', '==', 'published'))),
      getDocs(query(collection(db, 'opportunities'), where('status', '==', 'active'))),
      getDocs(query(collection(db, 'categories'), where('status', '==', 'active'))),
    ]);
    const demoIds = [
      ...newsSnap.docs.filter((d) => d.id.startsWith('demo-')),
      ...oppSnap.docs.filter((d) => d.id.startsWith('demo-')),
      ...catSnap.docs.filter((d) => d.id.startsWith('demo-')),
    ];
    return demoIds.length;
  } catch {
    return 0;
  }
}

export async function seedFullDemoContent(userRole?: string | null): Promise<DemoSeedResult> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in as an administrator to load demo content.');
  }

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(DEMO_REMOVED_LOCAL_KEY);
    } catch {
      // ignore
    }
  }

  const nowIso = new Date().toISOString();
  const isFullAdmin = userRole === 'super_admin' || userRole === 'admin';

  let createdOrUpdated = 0;
  let skipped = 0;
  const errors: string[] = [];

  if (isFullAdmin) {
    try {
      await setDoc(doc(db, 'settings', 'global'), { demoContentRemoved: false }, { merge: true });
    } catch {
      // non-fatal
    }

    for (const cat of DEMO_CATEGORIES) {
      const path = `categories/${cat.id}`;
      try {
        await setDoc(doc(db, 'categories', cat.id), {
          name: cat.name,
          slug: cat.slug,
          module: cat.module,
          description: cat.description,
          status: 'active',
          createdAt: nowIso,
        });
        createdOrUpdated++;
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, path);
        } catch (wrapped) {
          errors.push(
            `Category "${cat.name}": ${wrapped instanceof Error ? wrapped.message : 'Write failed'}`
          );
        }
      }
    }

    for (const page of DEMO_PAGES) {
      const path = `pages/${page.id}`;
      try {
        const payload: Record<string, any> = {
          title: page.title,
          slug: page.slug,
          content: page.content.trim(),
          status: page.status,
          lastUpdated: nowIso,
          seoTitle: page.seoTitle,
          seoDescription: page.seoDescription,
          isSystem: page.isSystem,
        };
        if (page.imageUrl) payload.imageUrl = page.imageUrl;
        await setDoc(doc(db, 'pages', page.id), payload);
        createdOrUpdated++;
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, path);
        } catch (wrapped) {
          errors.push(
            `Page "${page.title}": ${wrapped instanceof Error ? wrapped.message : 'Write failed'}`
          );
        }
      }
    }
  } else {
    skipped += DEMO_CATEGORIES.length + DEMO_PAGES.length;
  }

  for (const article of DEMO_NEWS) {
    const path = `news/${article.id}`;
    try {
      await setDoc(doc(db, 'news', article.id), {
        headline: article.headline,
        subtitle: article.subtitle,
        slug: article.slug,
        summary: article.summary,
        content: article.content.trim(),
        imageUrl: article.imageUrl,
        imageCaption: article.imageCaption,
        publishedAt: article.publishedAt,
        category: article.category,
        language: article.language,
        status: article.status,
        author: article.author,
        authorId: user.uid,
        featured: article.featured,
        views: article.views,
        tags: article.tags,
        seoTitle: article.seoTitle,
        seoDescription: article.seoDescription,
        relatedArticleIds: article.relatedArticleIds,
      });
      createdOrUpdated++;
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, path);
      } catch (wrapped) {
        errors.push(
          `News "${article.headline.slice(0, 40)}": ${
            wrapped instanceof Error ? wrapped.message : 'Write failed'
          }`
        );
      }
    }
  }

  for (const opp of DEMO_OPPORTUNITIES) {
    const path = `opportunities/${opp.id}`;
    try {
      const payload: Record<string, any> = {
        title: opp.title,
        slug: opp.slug,
        organization: opp.organization,
        coverImageUrl: opp.coverImageUrl,
        location: opp.location,
        deadline: opp.deadline,
        publishedAt: opp.publishedAt,
        category: opp.category,
        subCategory: opp.subCategory,
        type: opp.type,
        summary: opp.summary,
        description: opp.description.trim(),
        applyUrl: opp.applyUrl,
        status: opp.status,
        views: opp.views,
        clicks: opp.clicks,
        createdAt: opp.createdAt,
        featured: opp.featured,
        authorId: user.uid,
        seoTitle: opp.seoTitle,
        seoDescription: opp.seoDescription,
      };
      if (opp.experienceRequired) payload.experienceRequired = opp.experienceRequired;
      if (opp.educationRequired) payload.educationRequired = opp.educationRequired;
      if (opp.salary) payload.salary = opp.salary;
      if (opp.responsibilities) payload.responsibilities = opp.responsibilities;
      if (opp.qualifications) payload.qualifications = opp.qualifications;
      if (opp.requirements) payload.requirements = opp.requirements;
      if (opp.skills) payload.skills = opp.skills;
      if (opp.benefits) payload.benefits = opp.benefits;
      if (opp.applicationInstructions) payload.applicationInstructions = opp.applicationInstructions;
      if (opp.applyEmail) payload.applyEmail = opp.applyEmail;
      if (opp.relatedOpportunityIds) payload.relatedOpportunityIds = opp.relatedOpportunityIds;
      if (opp.institution) payload.institution = opp.institution;
      if (opp.country) payload.country = opp.country;
      if (opp.scholarshipType) payload.scholarshipType = opp.scholarshipType;
      if (opp.requiredDocuments) payload.requiredDocuments = opp.requiredDocuments;
      if (opp.tenderRef) payload.tenderRef = opp.tenderRef;
      if (opp.issuingOrg) payload.issuingOrg = opp.issuingOrg;
      if (opp.submissionInstructions) payload.submissionInstructions = opp.submissionInstructions;
      if (opp.downloadUrl) payload.downloadUrl = opp.downloadUrl;
      if (opp.contactInfo) payload.contactInfo = opp.contactInfo;

      await setDoc(doc(db, 'opportunities', opp.id), payload);
      createdOrUpdated++;
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, path);
      } catch (wrapped) {
        errors.push(
          `Opportunity "${opp.title.slice(0, 40)}": ${
            wrapped instanceof Error ? wrapped.message : 'Write failed'
          }`
        );
      }
    }
  }

  for (const comment of DEMO_COMMENTS) {
    const path = `comments/${comment.id}`;
    try {
      await setDoc(doc(db, 'comments', comment.id), {
        articleId: comment.articleId,
        authorName: comment.authorName,
        content: comment.content,
        status: 'approved',
        createdAt: comment.createdAt,
      });
      createdOrUpdated++;
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, path);
      } catch (wrapped) {
        errors.push(
          `Comment "${comment.id}": ${wrapped instanceof Error ? wrapped.message : 'Write failed'}`
        );
      }
    }
  }

  invalidatePublicCache();
  await logActivity(
    'settings',
    'create',
    `Loaded Full Demo Content pack (${createdOrUpdated} items seeded, ${skipped} skipped)`
  );

  return { createdOrUpdated, skipped, errors };
}

export async function removeDemoContent(): Promise<{ deleted: number; errors: string[] }> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in as a Super Administrator to remove demo content.');
  }

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DEMO_REMOVED_LOCAL_KEY, '1');
    } catch {
      // ignore
    }
  }

  try {
    await setDoc(doc(db, 'settings', 'global'), { demoContentRemoved: true }, { merge: true });
  } catch {
    // non-fatal
  }

  let deleted = 0;
  const errors: string[] = [];

  const targets: Array<{ col: string; id: string }> = [
    ...DEMO_NEWS.map((i) => ({ col: 'news', id: i.id })),
    ...DEMO_OPPORTUNITIES.map((i) => ({ col: 'opportunities', id: i.id })),
    ...DEMO_CATEGORIES.map((i) => ({ col: 'categories', id: i.id })),
    ...DEMO_COMMENTS.map((i) => ({ col: 'comments', id: i.id })),
  ];

  for (const t of targets) {
    const path = `${t.col}/${t.id}`;
    try {
      await deleteDoc(doc(db, t.col, t.id));
      deleted++;
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, path);
      } catch (wrapped) {
        errors.push(`${path}: ${wrapped instanceof Error ? wrapped.message : 'Delete failed'}`);
      }
    }
  }

  invalidatePublicCache();
  await logActivity('settings', 'delete', `Removed Demo Content pack (${deleted} items)`);

  return { deleted, errors };
}

export async function ensureRemoteJobsCategorySeeded(userRole?: string | null): Promise<boolean> {
  if (userRole !== 'super_admin' && userRole !== 'admin') return false;
  if (!auth.currentUser) return false;

  const remoteCat = DEMO_CATEGORIES.find((c) => c.id === 'demo-cat-jobs-remote');
  if (!remoteCat) return false;

  try {
    const enabled = await fetchIsDemoFallbackEnabled();
    if (!enabled) return false;

    const existingDoc = await getDoc(doc(db, 'categories', remoteCat.id));
    if (existingDoc.exists()) return false;

    const jobsCatSnap = await getDocs(
      query(collection(db, 'categories'), where('module', '==', 'Jobs'))
    );
    const alreadyExists = jobsCatSnap.docs.some((d) => {
      const data = d.data();
      return (
        data.status !== 'deleted' &&
        ((data.slug || '').toLowerCase() === 'remote-jobs' ||
          (data.name || '').trim().toLowerCase() === 'remote jobs')
      );
    });
    if (alreadyExists) return false;

    await setDoc(doc(db, 'categories', remoteCat.id), {
      name: remoteCat.name,
      slug: remoteCat.slug,
      module: remoteCat.module,
      description: remoteCat.description,
      status: 'active',
      createdAt: new Date().toISOString(),
    });
    invalidatePublicCache();
    return true;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, `categories/${remoteCat.id}`);
    } catch {
      // non-fatal background sync
    }
    return false;
  }
}

export async function ensureAutoSeedDemoOnAdminLogin(userRole?: string | null): Promise<void> {
  if (userRole !== 'super_admin' && userRole !== 'admin') return;
  if (typeof window !== 'undefined') {
    try {
      if (window.localStorage.getItem(DEMO_REMOVED_LOCAL_KEY) === '1') return;
      if (window.sessionStorage.getItem(DEMO_AUTOSEED_SESSION_KEY) === '1') return;
      window.sessionStorage.setItem(DEMO_AUTOSEED_SESSION_KEY, '1');
    } catch {
      // ignore storage errors
    }
  }

  try {
    const enabled = await fetchIsDemoFallbackEnabled();
    if (!enabled) return;
    const count = await getInstalledDemoCount();
    if (count === 0) {
      await seedFullDemoContent(userRole);
    } else {
      await ensureRemoteJobsCategorySeeded(userRole);
    }
  } catch {
    // non-fatal background auto-seed
  }
}
