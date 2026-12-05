import { CATEGORY_LABELS, LANGUAGE_META, PRIORITY_LABELS, UI_COPY } from '../shared/i18n.ts';
import type { CivicAnalysisReport, Coordinates, ReportLanguage } from '../shared/types.ts';

export function buildExportText(params: {
  language: ReportLanguage;
  complaintDraft: string;
  report: CivicAnalysisReport;
  locality: string;
  coordinates: Coordinates | null;
  requestId: string;
}): string {
  const { language, complaintDraft, report, locality, coordinates, requestId } = params;
  const copy = UI_COPY[language];
  const langInfo = LANGUAGE_META[language];

  const lines: string[] = [
    'NAGARLENS — See Better. Build Better Cities.',
    'Agentic Multimodal Civic Intelligence Platform (Citizen Review Draft)',
    copy.notSubmittedBanner,
    `Language: ${langInfo.englishLabel} (${langInfo.nativeLabel})`,
    `Reference ID (local/session only): ${requestId}`,
    `Generated: ${new Date().toLocaleString()}`,
  ];

  if (locality) {
    lines.push(`Locality / Landmark (reporter-provided): ${locality}`);
  }
  if (coordinates) {
    lines.push(
      `Opt-in Coordinates: ${coordinates.lat.toFixed(5)}, ${coordinates.lng.toFixed(5)}`,
    );
  }

  lines.push('', '--- COMPLAINT DRAFT ---', complaintDraft.trim() || '(No complaint draft generated)');

  if (report.issues.length > 0) {
    lines.push('', '--- DOCUMENTED ISSUES (FOR REVIEW) ---');
    report.issues.forEach((issue, idx) => {
      lines.push(
        `${idx + 1}. ${issue.title}`,
        `   Category: ${CATEGORY_LABELS[issue.category]}`,
        `   Suggested Priority: ${PRIORITY_LABELS[issue.priority].label} — ${issue.priority_reason}`,
        `   Visible Evidence: ${issue.evidence}`,
        `   Possible Impact: ${issue.possible_impact}`,
        `   Affected Users: ${issue.affected_users.join(', ')}`,
        `   Uncertainty / Limitations: ${issue.uncertainty}`,
        `   Generic Department Category (unverified jurisdiction): ${issue.suggested_department_category}`,
      );
    });
  }

  if (report.observations.length > 0) {
    lines.push('', '--- VISIBLE OBSERVATIONS (FROM PHOTO) ---');
    report.observations.forEach((obs) => lines.push(`- ${obs}`));
  }

  if (report.audio_summary || report.audio_claims.length > 0) {
    lines.push('', '--- SPOKEN VOICE NOTE CLAIMS (FROM AUDIO) ---');
    if (report.audio_summary) {
      lines.push(`Summary: ${report.audio_summary}`);
    }
    report.audio_claims.forEach((claim) => lines.push(`- ${claim}`));
  }

  if (report.user_claims.length > 0) {
    lines.push('', '--- REPORTER-TYPED CONTEXT (FROM TEXT) ---');
    report.user_claims.forEach((claim) => lines.push(`- ${claim}`));
  }

  lines.push(
    '',
    'Note: Review and edit all details before sharing with your local municipal grievance portal. NagarLens does not submit complaints automatically.',
  );

  return lines.join('\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}

export function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
