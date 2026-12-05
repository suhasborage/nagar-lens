import type {
  AnalysisStatus,
  IssueCategory,
  PriorityLevel,
  ReportLanguage,
} from './types.ts';

export const LANGUAGE_META: Record<
  ReportLanguage,
  { nativeLabel: string; englishLabel: string; htmlLang: string; isDevanagari: boolean }
> = {
  en: {
    nativeLabel: 'English',
    englishLabel: 'English',
    htmlLang: 'en',
    isDevanagari: false,
  },
  mr: {
    nativeLabel: 'मराठी',
    englishLabel: 'Marathi',
    htmlLang: 'mr',
    isDevanagari: true,
  },
  hi: {
    nativeLabel: 'हिन्दी',
    englishLabel: 'Hindi',
    htmlLang: 'hi',
    isDevanagari: true,
  },
};

export const CATEGORY_LABELS: Record<IssueCategory, string> = {
  road_surface: 'Road surface & potholes',
  footpath_sidewalk: 'Footpath & sidewalk condition',
  drainage_waterlogging: 'Drainage & waterlogging',
  waste_sanitation: 'Waste & sanitation',
  street_lighting: 'Street lighting & visibility',
  accessibility_barrier: 'Accessibility & mobility barrier',
  public_utility_hazard: 'Public utility hazard',
  traffic_signage: 'Traffic signage & markings',
  encroachment_obstruction: 'Pathway obstruction',
  other: 'General civic infrastructure',
};

export const PRIORITY_LABELS: Record<PriorityLevel, { label: string; description: string }> = {
  urgent: {
    label: 'Urgent priority',
    description: 'Immediate physical hazard to pedestrians, mobility-aid users, or traffic.',
  },
  high: {
    label: 'High priority',
    description: 'Significant obstruction or safety risk affecting daily public access.',
  },
  medium: {
    label: 'Medium priority',
    description: 'Noticeable civic defect or accessibility friction needing scheduled repair.',
  },
  low: {
    label: 'Low priority',
    description: 'Minor wear or maintenance item with limited immediate safety impact.',
  },
};

export const STATUS_LABELS: Record<
  AnalysisStatus,
  { heading: string; tone: 'issue' | 'clean' | 'unclear' | 'clarify' }
> = {
  issue_found: {
    heading: 'Potential civic issue documented for review',
    tone: 'issue',
  },
  no_issue: {
    heading: 'No visible civic or accessibility defect found',
    tone: 'clean',
  },
  insufficient_evidence: {
    heading: 'Insufficient visual evidence to assess',
    tone: 'unclear',
  },
  needs_clarification: {
    heading: 'One quick clarification needed',
    tone: 'clarify',
  },
};

export const UI_COPY: Record<
  ReportLanguage,
  {
    notSubmittedBanner: string;
    privacyHeadline: string;
    privacyBody: string;
    complaintSectionTitle: string;
    copyButton: string;
    copiedFeedback: string;
    downloadButton: string;
  }
> = {
  en: {
    notSubmittedBanner:
      'Draft for your review — no government submission or official acknowledgement has taken place.',
    privacyHeadline: 'Privacy & AI disclosure',
    privacyBody:
      'Your photo, optional voice note, and text are sent to Gemini on our server strictly to generate this structured analysis. Avoid capturing identifiable faces, license plates, or private information. Raw photos and audio are not retained by default.',
    complaintSectionTitle: 'Editable complaint draft',
    copyButton: 'Copy draft',
    copiedFeedback: 'Complaint draft copied to clipboard.',
    downloadButton: 'Download .txt',
  },
  mr: {
    notSubmittedBanner:
      'तुमच्या पुनरावलोकनासाठी मसुदा — कोणतीही शासकीय तक्रार नोंदवली गेलेली नाही किंवा अधिकृत पोचपावती मिळालेली नाही.',
    privacyHeadline: 'गोपनीयता आणि AI माहिती',
    privacyBody:
      'तुमचा फोटो, ऐच्छिक ध्वनी टिपण आणि मजकूर केवळ संरचित विश्लेषणासाठी आमच्या सर्व्हरद्वारे Gemini कडे पाठवले जातात. कृपया ओळखू येणारे चेहरे, वाहन क्रमांक किंवा वैयक्तिक माहिती टाळा. मूळ फोटो आणि ऑडिओ डीफॉल्टनुसार जतन केले जात नाहीत.',
    complaintSectionTitle: 'संपादनयोग्य तक्रार मसुदा',
    copyButton: 'मसुदा कॉपी करा',
    copiedFeedback: 'तक्रार मसुदा क्लिपबोर्डवर कॉपी झाला.',
    downloadButton: '.txt डाउनलोड करा',
  },
  hi: {
    notSubmittedBanner:
      'यह केवल आपकी समीक्षा के लिए ड्राफ्ट है — किसी सरकारी पोर्टल पर शिकायत दर्ज नहीं की गई है और न ही कोई आधिकारिक पुष्टि हुई है।',
    privacyHeadline: 'गोपनीयता और AI जानकारी',
    privacyBody:
      'आपकी तस्वीर, वैकल्पिक वॉइस नोट और विवरण केवल संरचित विश्लेषण बनाने के लिए हमारे सर्वर से Gemini को भेजे जाते हैं। कृपया पहचाने जाने वाले चेहरे, वाहन नंबर या निजी जानकारी से बचें। मूल फोटो और ऑडिओ डिफ़ॉल्ट रूप से सहेजे नहीं जाते।',
    complaintSectionTitle: 'संपादन योग्य शिकायत ड्राफ्ट',
    copyButton: 'ड्राफ्ट कॉपी करें',
    copiedFeedback: 'शिकायत ड्राफ्ट क्लिपबोर्ड पर कॉपी हो गया।',
    downloadButton: '.txt डाउनलोड करें',
  },
};
