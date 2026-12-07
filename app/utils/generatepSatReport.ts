// app/utils/generatePsatReport.ts
// SmartMathz PSAT Readiness Report — same visual language as the GED/SAT
// reports. Domain tables are built directly from each stored question's own
// `domain` field (no separate mapping file needed — the pool already tags
// every item, unlike GED's fixed bank which needed index-range mapping).

import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { PSAT_SECTIONS, RW_TOTAL, MATH_TOTAL } from '@/app/data/pSatconfig';

interface PsatQuestion {
  id?: string;
  question: string;
  options: string[];
  correctAnswer?: string;
  answer?: string;
  domain?: string;
}

export interface PsatReportParams {
  studentName: string;
  studentEmail?: string;
  testDate: string;
  questions: PsatQuestion[]; // 98, in order: rw1, rw2, math1, math2
  answers: Record<string, string>;
  durations?: { totalDuration?: number; mathDuration?: number; elaDuration?: number };
}

// Fixed display order for each pool's domains — keeps report tables stable
// regardless of which order domains happen to appear in a random draw.
const RW_DOMAIN_ORDER = ["Information and Ideas", "Craft and Structure", "Expression of Ideas", "Standard English Conventions"];
const MATH_DOMAIN_ORDER = ["Algebra", "Advanced Math", "Problem-Solving and Data Analysis", "Geometry and Trigonometry"];

function getReadinessBand(correctOf98: number): { label: string; color: [number, number, number] } {
  const pct = (correctOf98 / 98) * 100;
  if (pct >= 80) return { label: "Strong", color: [22, 101, 52] };
  if (pct >= 65) return { label: "Solid Foundation", color: [37, 99, 235] };
  if (pct >= 45) return { label: "Developing", color: [217, 119, 6] };
  return { label: "Foundational", color: [185, 28, 28] };
}

const fmtDuration = (s?: number) => {
  if (!s || s <= 0) return "—";
  const m = Math.floor(s / 60), sec = s % 60;
  return `${m}m ${sec}s`;
};

export function generatePsatReport(params: PsatReportParams): void {
  const { studentName, studentEmail, testDate, questions, answers, durations } = params;

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const M = 14;
  const cW = pageW - M * 2;
  const FOOTER_CLEAR = 12;
  let y = 0;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - FOOTER_CLEAR) { doc.addPage(); y = 18; }
  };

  const resolveGiven = (q: PsatQuestion) => {
    const raw = (q.id ? answers?.[q.id] : undefined) ?? answers?.[q.question];
    if (raw == null || raw === "") return undefined;
    const letter = String(raw).trim();
    if (/^[A-D]$/i.test(letter) && q.options?.length) {
      const L = letter.toUpperCase();
      const opt = q.options.find(
        (o) => o === L || o.startsWith(`${L}.`) || o.startsWith(`${L} `)
      );
      if (opt) return opt.startsWith(`${L}.`) || opt.startsWith(`${L} `) ? opt : `${L}. ${opt}`;
      return L;
    }
    return String(raw);
  };

  const isCorrect = (q: PsatQuestion) => {
    const given = resolveGiven(q);
    const want = q.correctAnswer || q.answer;
    if (!given || !want) return false;
    const givenLetter = given.trim().match(/^([A-D])\b/i)?.[1]?.toUpperCase();
    const wantLetter = String(want).trim().match(/^([A-D])\b/i)?.[1]?.toUpperCase();
    if (givenLetter && wantLetter) return givenLetter === wantLetter;
    return (
      given === want ||
      given.startsWith(`${want}.`) ||
      String(want).startsWith(`${given}.`)
    );
  };

  const rwQuestions = [...questions.slice(0, 27), ...questions.slice(27, 54)];
  const mathQuestions = [...questions.slice(54, 76), ...questions.slice(76, 98)];

  const buildDomainTable = (qs: PsatQuestion[], order: string[]) => {
    const map: Record<string, { correct: number; total: number }> = {};
    qs.forEach((q) => {
      const d = q.domain ?? "Other";
      if (!map[d]) map[d] = { correct: 0, total: 0 };
      map[d].total += 1;
      if (isCorrect(q)) map[d].correct += 1;
    });
    const ordered = order.filter((d) => map[d]);
    const extra = Object.keys(map).filter((d) => !order.includes(d));
    return [...ordered, ...extra].map((d) => ({
      name: d, correct: map[d].correct, total: map[d].total,
      score: map[d].total ? Math.round((map[d].correct / map[d].total) * 100) : 0,
    }));
  };

  const rwCorrect = rwQuestions.filter(isCorrect).length;
  const mathCorrect = mathQuestions.filter(isCorrect).length;
  const rwScore = rwQuestions.length ? Math.round((rwCorrect / rwQuestions.length) * 100) : 0;
  const mathScore = mathQuestions.length ? Math.round((mathCorrect / mathQuestions.length) * 100) : 0;

  const sections = [
    { label: "Reading & Writing", color: [5, 150, 105] as [number, number, number], tint: [236, 253, 245] as [number, number, number],
      correct: rwCorrect, total: rwQuestions.length, score: rwScore, domains: buildDomainTable(rwQuestions, RW_DOMAIN_ORDER) },
    { label: "Math", color: [79, 70, 229] as [number, number, number], tint: [238, 242, 255] as [number, number, number],
      correct: mathCorrect, total: mathQuestions.length, score: mathScore, domains: buildDomainTable(mathQuestions, MATH_DOMAIN_ORDER) },
  ];

  const totalCorrect = rwCorrect + mathCorrect;
  const totalQuestions = rwQuestions.length + mathQuestions.length;
  const overallScore = totalQuestions ? Math.round((totalCorrect / totalQuestions) * 100) : 0;
  const band = getReadinessBand(totalCorrect);

  const allDomains = sections.flatMap((s) => s.domains.map((d) => ({ ...d, section: s.label })));
  const weakest = [...allDomains].sort((a, b) => a.score - b.score).slice(0, 2);
  const strongest = [...allDomains].sort((a, b) => b.score - a.score).slice(0, 2);

  // ══════════════════════════════════════════════════════════════════════════
  // HEADER
  // ══════════════════════════════════════════════════════════════════════════
  doc.setFillColor(26, 46, 5);
  doc.rect(0, 0, pageW, 34, "F");
  doc.setFillColor(127, 181, 9);
  doc.rect(0, 34, pageW, 1.2, "F");

  doc.setTextColor(163, 217, 38);
  doc.setFontSize(9); doc.setFont("helvetica", "bold");
  doc.text("SMARTMATHZ", M, 12);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16); doc.setFont("helvetica", "bold");
  doc.text("PSAT Readiness Diagnostic Report", M, 21);
  doc.setFontSize(8.5); doc.setFont("helvetica", "normal");
  doc.setTextColor(220, 230, 200);
  doc.text("4-Module Reading, Writing & Math Readiness Assessment", M, 27.5);

  doc.setFontSize(8); doc.setTextColor(255, 255, 255);
  doc.text(`Generated: ${testDate}`, pageW - M, 12, { align: "right" });

  y = 42;

  doc.setFillColor(248, 250, 245);
  doc.roundedRect(M, y, cW, 21, 2, 2, "F");
  doc.setTextColor(31, 41, 55); doc.setFontSize(9);
  doc.setFont("helvetica", "bold"); doc.text("Student:", M + 4, y + 6.5);
  doc.setFont("helvetica", "normal"); doc.text(studentName || "Student", M + 22, y + 6.5);
  doc.setFont("helvetica", "bold"); doc.text("Email:", M + 4, y + 12.5);
  doc.setFont("helvetica", "normal"); doc.text(studentEmail || "N/A", M + 22, y + 12.5);
  doc.setFont("helvetica", "bold"); doc.text("Total Time:", pageW - M - 45, y + 6.5);
  doc.setFont("helvetica", "normal"); doc.text(fmtDuration(durations?.totalDuration), pageW - M - 4, y + 6.5, { align: "right" });
  doc.setFontSize(7); doc.setTextColor(75, 85, 99);
  doc.text("SmartMathz PSAT Readiness Diagnostic — questions randomly drawn from a pooled question bank", M + 4, y + 19.5);

  y += 26;

  // ══════════════════════════════════════════════════════════════════════════
  // HERO
  // ══════════════════════════════════════════════════════════════════════════
  const badgeR = 17;
  const badgeCx = M + badgeR;
  const badgeCy = y + badgeR;

  doc.setFillColor(...band.color);
  doc.circle(badgeCx, badgeCy, badgeR, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(20); doc.setFont("helvetica", "bold");
  doc.text(`${overallScore}%`, badgeCx, badgeCy + 2, { align: "center" });
  doc.setFontSize(6.5); doc.setFont("helvetica", "normal");
  doc.text("OVERALL", badgeCx, badgeCy + 7.5, { align: "center" });

  const heroTextX = M + badgeR * 2 + 8;
  doc.setTextColor(...band.color);
  doc.setFontSize(15); doc.setFont("helvetica", "bold");
  doc.text(band.label, heroTextX, y + 8);
  doc.setTextColor(75, 85, 99); doc.setFontSize(8.5); doc.setFont("helvetica", "normal");
  doc.text(`${totalCorrect} of ${totalQuestions} questions correct across Reading & Writing and Math.`, heroTextX, y + 15, { maxWidth: cW - badgeR * 2 - 12 });
  doc.setFontSize(7.5); doc.setTextColor(120, 128, 140);
  doc.text("This is a SmartMathz readiness diagnostic, not an official College Board PSAT/NMSQT.", heroTextX, y + 22);

  y += badgeR * 2 + 8;

  // ══════════════════════════════════════════════════════════════════════════
  // SECTION SCORE BARS
  // ══════════════════════════════════════════════════════════════════════════
  ensureSpace(6 + sections.length * 11);
  doc.setFontSize(9.5); doc.setFont("helvetica", "bold"); doc.setTextColor(17, 24, 39);
  doc.text("SECTION SCORES", M, y);
  y += 6;

  const barX = M + 48;
  const barW = cW - 48 - 18;
  const barH = 5.5;

  sections.forEach((s) => {
    doc.setFontSize(8); doc.setFont("helvetica", "bold"); doc.setTextColor(55, 65, 81);
    doc.text(s.label, M, y + barH - 1, { maxWidth: 44 });

    doc.setFillColor(240, 240, 244);
    doc.roundedRect(barX, y, barW, barH, 1.5, 1.5, "F");
    const fillW = Math.max(4, (s.score / 100) * barW);
    doc.setFillColor(...s.color);
    doc.roundedRect(barX, y, fillW, barH, 1.5, 1.5, "F");

    doc.setFontSize(8.5); doc.setFont("helvetica", "bold"); doc.setTextColor(...s.color);
    doc.text(`${s.score}%`, barX + barW + 4, y + barH - 1);

    y += 10.5;
  });

  y += 4;

  // ══════════════════════════════════════════════════════════════════════════
  // PER-SECTION DOMAIN TABLES
  // ══════════════════════════════════════════════════════════════════════════
  sections.forEach((s) => {
    ensureSpace(14 + s.domains.length * 8);

    doc.setFillColor(...s.tint);
    doc.roundedRect(M, y, cW, 8, 1.5, 1.5, "F");
    doc.setTextColor(...s.color); doc.setFontSize(8.5); doc.setFont("helvetica", "bold");
    doc.text(s.label.toUpperCase(), M + 3, y + 5.5);
    doc.setFontSize(7.5); doc.setFont("helvetica", "normal"); doc.setTextColor(90, 90, 90);
    doc.text(`${s.correct}/${s.total} correct · ${s.score}% overall`, pageW - M - 3, y + 5.5, { align: "right" });
    y += 11;

    autoTable(doc, {
      startY: y,
      head: [["Domain", "Score", "Correct"]],
      body: s.domains.map((d) => [d.name, `${d.score}%`, `${d.correct}/${d.total}`]),
      theme: "plain",
      styles: { fontSize: 7.8, cellPadding: 2.4 },
      headStyles: { fillColor: s.color, textColor: [255, 255, 255], fontStyle: "bold" },
      alternateRowStyles: { fillColor: s.tint },
      columnStyles: {
        0: { cellWidth: cW * 0.55, fontStyle: "bold" },
        1: { cellWidth: cW * 0.22, halign: "center" },
        2: { cellWidth: cW * 0.23, halign: "center" },
      },
      margin: { left: M, right: M },
    });

    y = (doc as any).lastAutoTable.finalY + 6;
  });

  // ══════════════════════════════════════════════════════════════════════════
  // SUMMARY
  // ══════════════════════════════════════════════════════════════════════════
  ensureSpace(34);
  doc.setFontSize(9.5); doc.setFont("helvetica", "bold"); doc.setTextColor(17, 24, 39);
  doc.text("STUDY PRIORITIES", M, y);
  y += 5;

  doc.setFillColor(254, 252, 232);
  const summaryLines = [
    `Focus areas: ${weakest.map((d) => d.name).join(", ")}.`,
    `Current strengths: ${strongest.map((d) => d.name).join(", ")}.`,
    `Recommendation: since each attempt draws a fresh random question set, retaking this diagnostic after targeted review of the focus areas above will give an updated, comparable readiness picture.`,
  ];
  const wrapped = summaryLines.flatMap((line) => doc.splitTextToSize(line, cW - 8));
  const summaryH = wrapped.length * 4.2 + 8;
  doc.roundedRect(M, y, cW, summaryH, 2, 2, "F");
  doc.setDrawColor(234, 179, 8);
  doc.roundedRect(M, y, cW, summaryH, 2, 2, "S");
  doc.setTextColor(92, 76, 3); doc.setFontSize(8); doc.setFont("helvetica", "normal");
  doc.text(wrapped, M + 4, y + 6);
  y += summaryH + 8;

  if (durations) {
    ensureSpace(18);
    doc.setFontSize(9.5); doc.setFont("helvetica", "bold"); doc.setTextColor(17, 24, 39);
    doc.text("TIME BREAKDOWN", M, y);
    y += 5;
    doc.setFillColor(249, 250, 251);
    doc.roundedRect(M, y, cW, 13, 2, 2, "F");
    doc.setDrawColor(229, 231, 235);
    doc.roundedRect(M, y, cW, 13, 2, 2, "S");
    const items = [
      { l: "Reading & Writing", v: fmtDuration(durations.elaDuration) },
      { l: "Math", v: fmtDuration(durations.mathDuration) },
      { l: "Total", v: fmtDuration(durations.totalDuration) },
    ];
    const colW = cW / items.length;
    items.forEach((it, i) => {
      const cx = M + colW * i + colW / 2;
      doc.setFontSize(6.5); doc.setTextColor(107, 114, 128);
      doc.text(it.l.toUpperCase(), cx, y + 5, { align: "center" });
      doc.setFontSize(8.5); doc.setFont("helvetica", "bold"); doc.setTextColor(17, 24, 39);
      doc.text(it.v, cx, y + 10.5, { align: "center" });
      doc.setFont("helvetica", "normal");
    });
    y += 19;
  }

  const pageCount = (doc as any).getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFillColor(26, 46, 5);
    doc.rect(0, pageH - 10, pageW, 10, "F");
    doc.setTextColor(255, 255, 255); doc.setFontSize(7); doc.setFont("helvetica", "normal");
    doc.text("SmartMathz · PSAT Readiness Diagnostic · www.smartmathz.com", M, pageH - 4);
    doc.text(`Page ${p} of ${pageCount}`, pageW - M, pageH - 4, { align: "right" });
  }

  const safeName = (studentName || "Student").replace(/\s+/g, "_");
  doc.save(`SmartMathz_PSAT_Report_${safeName}.pdf`);
}