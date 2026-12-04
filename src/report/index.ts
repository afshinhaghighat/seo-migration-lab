export { ISSUE_INFO, ISSUE_TYPES, type IssueInfo } from './codes.js';
export { formatTrace, groupByIssue, type IssueGroup } from './group.js';
export { formatHtmlReport } from './html.js';
export { formatJsonReport, formatMarkdownReport } from './markdown.js';
export { formatTextReport, type TextReportOptions } from './text.js';

import type { Report } from '../types.js';
import { formatHtmlReport } from './html.js';
import { formatJsonReport, formatMarkdownReport } from './markdown.js';
import { formatTextReport } from './text.js';

export type ReportFormat = 'text' | 'json' | 'markdown' | 'html';

export function formatReport(report: Report, format: ReportFormat, color = false): string {
  switch (format) {
    case 'json':
      return formatJsonReport(report);
    case 'markdown':
      return formatMarkdownReport(report);
    case 'html':
      return formatHtmlReport(report);
    default:
      return formatTextReport(report, { color });
  }
}
