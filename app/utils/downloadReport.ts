import { generateReport, generateReportBase64, type ReportParams } from "@/app/utils/generateReport";

type DownloadReportParams = ReportParams & {
  satReadingScore?: number | null;
  satMathScore?: number | null;
  satCorrectCount?: number;
};

/** Downloads the evaluation report and emails a copy in the background. */
export function downloadReport(reportParams: DownloadReportParams) {
  const {
    userName, userEmail, gradeParam, testId, score,
    mathScore, elaScore, scienceScore,
    isSat = false, satReadingScore = null, satMathScore = null,
    mathDuration, elaDuration, scienceDuration,
  } = reportParams;

  generateReport(reportParams);

  if (!userEmail) return;
  const pdfBase64 = generateReportBase64(reportParams);
  const formatSecs = (s: number) => `${Math.floor(s / 60)}m ${Math.floor(s % 60)}s`;
  const totalTimeSec = (mathDuration ?? 0) + (elaDuration ?? 0) + (scienceDuration ?? 0);
  const overallScore = isSat
    ? (((satReadingScore ?? 0) + (satMathScore ?? 0)) / 2).toFixed(2)
    : score;

  Promise.race([
    fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/send-result-email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify({
        studentName: userName,
        studentEmail: userEmail,
        grade: gradeParam ?? "",
        testType: testId,
        overallScore,
        mathScore: isSat ? satMathScore : mathScore,
        elaScore: isSat ? satReadingScore : elaScore,
        scienceScore: isSat ? null : scienceScore,
        totalTime: totalTimeSec > 0 ? formatSecs(totalTimeSec) : null,
        isSat,
        pdfBase64,
        pdfFileName: "SmartMathz_Evaluation_Report.pdf",
      }),
    }),
    // Abort after 4 seconds no matter what — never hangs auth
    new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 4000)),
  ]).catch(() => {
    // Silently ignore — PDF already downloaded, email is a bonus
  });
}
