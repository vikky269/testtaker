// app/components/QuizModals.tsx
// All 6 modal dialogs used during the quiz — rendered from page.tsx

// interface QuizModalsProps {
//   unansweredCount: number;

//   // Visibility flags
//   showConfirmModal: boolean;         // Math section — unanswered warning
//   showConfirmElaModal: boolean;      // ELA section — unanswered warning
//   showConfirmSubmissionModal: boolean; // Science section — unanswered warning
//   showGradeModal: boolean;           // Math complete → offer ELA
//   showScienceModal: boolean;         // ELA complete → offer Science
//   showSatModal: boolean;             // SAT reading complete → offer Math

//   // Handlers
//   onCancelConfirm: () => void;
//   onConfirmMathSubmit: () => void;
//   onCancelElaConfirm: () => void;
//   onConfirmElaSubmit: () => void;
//   onCancelSubmission: () => void;
//   onConfirmFinalSubmit: () => void;
//   onSkipEla: () => void;
//   onTakeEla: () => void;
//   onTakeScience: () => void;
//   onContinueMath: () => void;
// }

// export default function QuizModals({
//   unansweredCount,
//   showConfirmModal,
//   showConfirmElaModal,
//   showConfirmSubmissionModal,
//   showGradeModal,
//   showScienceModal,
//   showSatModal,
//   onCancelConfirm,
//   onConfirmMathSubmit,
//   onCancelElaConfirm,
//   onConfirmElaSubmit,
//   onCancelSubmission,
//   onConfirmFinalSubmit,
//   onSkipEla,
//   onTakeEla,
//   onTakeScience,
//   onContinueMath,
// }: QuizModalsProps) {
//   return (
//     <>
//       {/* ── Math: unanswered warning before ELA ── */}
//       {showConfirmModal && (
//         <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
//           <div className="bg-white rounded-lg p-6 max-w-md w-full shadow-lg">
//             <h2 className="text-lg font-semibold mb-4">Unanswered Questions</h2>
//             <p className="mb-4 text-gray-700">
//               You have <strong>{unansweredCount}</strong> unanswered question
//               {unansweredCount > 1 ? "s" : ""}. Are you sure you want to submit and move to ELA?
//             </p>
//             <div className="flex justify-end gap-4">
//               <button onClick={onCancelConfirm} className="px-4 py-2 bg-gray-300 text-gray-800 rounded cursor-pointer">
//                 Cancel
//               </button>
//               <button onClick={onConfirmMathSubmit} className="px-4 py-2 bg-red-600 text-white rounded cursor-pointer">
//                 Yes, Submit
//               </button>
//             </div>
//           </div>
//         </div>
//       )}

//       {/* ── ELA: unanswered warning before Science ── */}
//       {showConfirmElaModal && (
//         <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
//           <div className="bg-white rounded-lg p-6 max-w-md w-full shadow-lg">
//             <h2 className="text-lg font-semibold mb-4">Unanswered Questions</h2>
//             <p className="mb-4 text-gray-700">
//               You have <strong>{unansweredCount}</strong> unanswered question
//               {unansweredCount > 1 ? "s" : ""}. Are you sure you want to submit and move to Science?
//             </p>
//             <div className="flex justify-end gap-4">
//               <button onClick={onCancelElaConfirm} className="px-4 py-2 bg-gray-300 text-gray-800 rounded cursor-pointer">
//                 Cancel
//               </button>
//               <button onClick={onConfirmElaSubmit} className="px-4 py-2 bg-red-600 text-white rounded cursor-pointer">
//                 Yes, Submit
//               </button>
//             </div>
//           </div>
//         </div>
//       )}

//       {/* ── Science: unanswered warning before final submit ── */}
//       {showConfirmSubmissionModal && (
//         <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
//           <div className="bg-white rounded-lg p-6 max-w-md w-full shadow-lg">
//             <h2 className="text-lg font-semibold mb-4">Unanswered Questions</h2>
//             <p className="mb-4 text-gray-700">
//               You have <strong>{unansweredCount}</strong> unanswered question
//               {unansweredCount > 1 ? "s" : ""}. Are you sure you want to submit and end the evaluation?
//             </p>
//             <div className="flex justify-end gap-4">
//               <button onClick={onCancelSubmission} className="px-4 py-2 bg-gray-300 text-gray-800 rounded cursor-pointer">
//                 Cancel
//               </button>
//               <button onClick={onConfirmFinalSubmit} className="px-4 py-2 bg-red-600 text-white rounded cursor-pointer">
//                 Yes, Submit
//               </button>
//             </div>
//           </div>
//         </div>
//       )}

//       {/* ── Math complete → offer ELA ── */}
//       {showGradeModal && (
//         <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
//           <div className="bg-white rounded-lg p-6 max-w-md w-full shadow-lg">
//             <h2 className="text-xl font-bold mb-4">Math Section Complete</h2>
//             <p className="mb-4">You&apos;ve finished the Math section. Would you like to continue with ELA?</p>
//             <div className="flex justify-end gap-4">
//               {/* <button onClick={onSkipEla} className="px-4 py-2 bg-gray-400 text-white rounded cursor-pointer" disabled>
//                 Skip ELA
//               </button> */}
//               <button onClick={onTakeEla} className="px-4 py-2 bg-green-600 text-white rounded cursor-pointer">
//                 Take ELA
//               </button>
//             </div>
//           </div>
//         </div>
//       )}

//       {/* ── ELA complete → offer Science ── */}
//       {showScienceModal && (
//         <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
//           <div className="bg-white rounded-lg p-6 max-w-md w-full shadow-lg">
//             <h2 className="text-xl font-bold mb-4">ELA Section Complete</h2>
//             <p className="mb-4">You&apos;ve finished ELA. Would you like to continue with Science?</p>
//             <div className="flex justify-end gap-4">
//               <button onClick={onTakeScience} className="px-4 py-2 cursor-pointer bg-green-600 text-white rounded">
//                 Take Science
//               </button>
//             </div>
//           </div>
//         </div>
//       )}

//       {/* ── SAT: reading complete → offer Math ── */}
//       {showSatModal && (
//         <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
//           <div className="bg-white rounded-lg p-6 max-w-md w-full shadow-lg">
//             <h2 className="text-xl font-bold mb-4">Continue to Math Section</h2>
//             <p className="mb-4">You have completed the Reading &amp; Verbal section. Ready to begin Math?</p>
//             <div className="flex justify-end gap-4">
//               <button onClick={onContinueMath} className="px-4 py-2 bg-green-600 text-white rounded cursor-pointer">
//                 Start Math Section
//               </button>
//             </div>
//           </div>
//         </div>
//       )}
//     </>
//   );
// }






// app/modals/quizModals.tsx
// All modal dialogs used during the quiz — rendered from page.tsx / QuizBody.tsx
// NEW at the bottom: two generic modals that power the GED 4-section flow,
// driven entirely by props the GED page supplies. Nothing above them changed.

interface QuizModalsProps {
  unansweredCount: number;

  // Visibility flags
  showConfirmModal: boolean;         // Math section — unanswered warning
  showConfirmElaModal: boolean;      // ELA section — unanswered warning
  showConfirmSubmissionModal: boolean; // Science section — unanswered warning
  showGradeModal: boolean;           // Math complete → offer ELA
  showScienceModal: boolean;         // ELA complete → offer Science
  showSatModal: boolean;             // SAT reading complete → offer Math

  // Handlers
  onCancelConfirm: () => void;
  onConfirmMathSubmit: () => void;
  onCancelElaConfirm: () => void;
  onConfirmElaSubmit: () => void;
  onCancelSubmission: () => void;
  onConfirmFinalSubmit: () => void;
  onSkipEla: () => void;
  onTakeEla: () => void;
  onTakeScience: () => void;
  onContinueMath: () => void;

  // ── NEW: generic modals used by the GED (4-section) flow ─────────────────
  gedTransitionModal?: { fromLabel: string; toLabel: string } | null;
  onGedTransitionContinue?: () => void;
  gedUnansweredModal?: { count: number; toLabel: string; isFinal: boolean } | null;
  onGedUnansweredCancel?: () => void;
  onGedUnansweredConfirm?: () => void;
  gedEarlySubmitModal?: { count: number; examLabel?: string; modeLabel?: string } | null;
  onGedEarlySubmitCancel?: () => void;
  onGedEarlySubmitConfirm?: () => void;
  /** Confirm before final grade (Finish Section on last module with no blanks). */
  finalSubmitConfirmModal?: {
    examLabel: string;
    modeLabel: string;
    unanswered: number;
  } | null;
  onFinalSubmitCancel?: () => void;
  onFinalSubmitConfirm?: () => void;
  /** Non-dismissible overlay while grade API runs. */
  submittingOverlay?: { examLabel: string; modeLabel: string } | null;
}

export default function QuizModals({
  unansweredCount,
  showConfirmModal,
  showConfirmElaModal,
  showConfirmSubmissionModal,
  showGradeModal,
  showScienceModal,
  showSatModal,
  onCancelConfirm,
  onConfirmMathSubmit,
  onCancelElaConfirm,
  onConfirmElaSubmit,
  onCancelSubmission,
  onConfirmFinalSubmit,
  onSkipEla,
  onTakeEla,
  onTakeScience,
  onContinueMath,
  gedTransitionModal,
  onGedTransitionContinue,
  gedUnansweredModal,
  onGedUnansweredCancel,
  onGedUnansweredConfirm,
  gedEarlySubmitModal,
  onGedEarlySubmitCancel,
  onGedEarlySubmitConfirm,
  finalSubmitConfirmModal,
  onFinalSubmitCancel,
  onFinalSubmitConfirm,
  submittingOverlay,
}: QuizModalsProps) {
  return (
    <>
      {/* ── Math: unanswered warning before ELA ── */}
      {showConfirmModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md w-full shadow-lg">
            <h2 className="text-lg font-semibold mb-4">Unanswered Questions</h2>
            <p className="mb-4 text-gray-700">
              You have <strong>{unansweredCount}</strong> unanswered question
              {unansweredCount > 1 ? "s" : ""}. Are you sure you want to submit and move to ELA?
            </p>
            <div className="flex justify-end gap-4">
              <button onClick={onCancelConfirm} className="px-4 py-2 bg-gray-300 text-gray-800 rounded cursor-pointer">
                Cancel
              </button>
              <button onClick={onConfirmMathSubmit} className="px-4 py-2 bg-red-600 text-white rounded cursor-pointer">
                Yes, Submit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── ELA: unanswered warning before Science ── */}
      {showConfirmElaModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md w-full shadow-lg">
            <h2 className="text-lg font-semibold mb-4">Unanswered Questions</h2>
            <p className="mb-4 text-gray-700">
              You have <strong>{unansweredCount}</strong> unanswered question
              {unansweredCount > 1 ? "s" : ""}. Are you sure you want to submit and move to Science?
            </p>
            <div className="flex justify-end gap-4">
              <button onClick={onCancelElaConfirm} className="px-4 py-2 bg-gray-300 text-gray-800 rounded cursor-pointer">
                Cancel
              </button>
              <button onClick={onConfirmElaSubmit} className="px-4 py-2 bg-red-600 text-white rounded cursor-pointer">
                Yes, Submit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Science: unanswered warning before final submit ── */}
      {showConfirmSubmissionModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md w-full shadow-lg">
            <h2 className="text-lg font-semibold mb-4">Unanswered Questions</h2>
            <p className="mb-4 text-gray-700">
              You have <strong>{unansweredCount}</strong> unanswered question
              {unansweredCount > 1 ? "s" : ""}. Are you sure you want to submit and end the evaluation?
            </p>
            <div className="flex justify-end gap-4">
              <button onClick={onCancelSubmission} className="px-4 py-2 bg-gray-300 text-gray-800 rounded cursor-pointer">
                Cancel
              </button>
              <button onClick={onConfirmFinalSubmit} className="px-4 py-2 bg-red-600 text-white rounded cursor-pointer">
                Yes, Submit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Math complete → offer ELA ── */}
      {showGradeModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md w-full shadow-lg">
            <h2 className="text-xl font-bold mb-4">Math Section Complete</h2>
            <p className="mb-4">You&apos;ve finished the Math section. Would you like to continue with ELA?</p>
            <div className="flex justify-end gap-4">
              <button onClick={onTakeEla} className="px-4 py-2 bg-green-600 text-white rounded cursor-pointer">
                Take ELA
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── ELA complete → offer Science ── */}
      {showScienceModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md w-full shadow-lg">
            <h2 className="text-xl font-bold mb-4">ELA Section Complete</h2>
            <p className="mb-4">You&apos;ve finished ELA. Would you like to continue with Science?</p>
            <div className="flex justify-end gap-4">
              <button onClick={onTakeScience} className="px-4 py-2 cursor-pointer bg-green-600 text-white rounded">
                Take Science
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── SAT: reading complete → offer Math ── */}
      {showSatModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md w-full shadow-lg">
            <h2 className="text-xl font-bold mb-4">Continue to Math Section</h2>
            <p className="mb-4">You have completed the Reading &amp; Verbal section. Ready to begin Math?</p>
            <div className="flex justify-end gap-4">
              <button onClick={onContinueMath} className="px-4 py-2 bg-green-600 text-white rounded cursor-pointer">
                Start Math Section
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          NEW — generic GED modals (4-section flow: Math → RLA → Science → Social Studies)
          ══════════════════════════════════════════════════════════════════ */}

      {/* Section complete → offer the next GED section */}
      {gedTransitionModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md w-full shadow-lg">
            <h2 className="text-xl font-bold mb-4">{gedTransitionModal.fromLabel} Complete</h2>
            <p className="mb-4">
              You&apos;ve finished {gedTransitionModal.fromLabel}. Would you like to continue with{" "}
              <strong>{gedTransitionModal.toLabel}</strong>?
            </p>
            <div className="flex justify-end gap-4">
              <button onClick={onGedTransitionContinue} className="px-4 py-2 bg-green-600 text-white rounded cursor-pointer">
                Take {gedTransitionModal.toLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unanswered warning before moving to the next GED section (or final submit) */}
      {gedUnansweredModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md w-full shadow-lg">
            <h2 className="text-lg font-semibold mb-4">Unanswered Questions</h2>
            <p className="mb-4 text-gray-700">
              You have <strong>{gedUnansweredModal.count}</strong> unanswered question
              {gedUnansweredModal.count > 1 ? "s" : ""}. Are you sure you want to submit and{" "}
              {gedUnansweredModal.isFinal ? "end the assessment" : `move to ${gedUnansweredModal.toLabel}`}?
            </p>
            <div className="flex justify-end gap-4">
              <button onClick={onGedUnansweredCancel} className="px-4 py-2 bg-gray-300 text-gray-800 rounded cursor-pointer">
                Cancel
              </button>
              <button onClick={onGedUnansweredConfirm} className="px-4 py-2 bg-red-600 text-white rounded cursor-pointer">
                Yes, Submit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Early submit of the full assessment from any question */}
      {gedEarlySubmitModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-lg">
            <h2 className="text-lg font-bold text-gray-900 mb-2">Submit assessment now?</h2>
            <p className="mb-5 text-sm text-gray-600 leading-relaxed">
              {gedEarlySubmitModal.count > 0 ? (
                <>
                  You still have <strong>{gedEarlySubmitModal.count}</strong> unanswered question
                  {gedEarlySubmitModal.count > 1 ? "s" : ""}. If you submit now, those will be
                  marked blank and you won&apos;t be able to change your answers.
                </>
              ) : (
                <>
                  You&apos;re about to submit your{" "}
                  <strong>
                    {gedEarlySubmitModal.modeLabel || "assessment"}
                    {gedEarlySubmitModal.examLabel ? ` ${gedEarlySubmitModal.examLabel}` : ""}
                  </strong>
                  . This can&apos;t be undone.
                </>
              )}
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={onGedEarlySubmitCancel}
                className="flex-1 px-4 py-2.5 bg-gray-100 text-gray-700 text-sm font-semibold rounded-xl cursor-pointer hover:bg-gray-200"
              >
                Keep answering
              </button>
              <button
                type="button"
                onClick={onGedEarlySubmitConfirm}
                className="flex-1 px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white text-sm font-bold rounded-xl cursor-pointer"
              >
                Yes, submit now
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Final submit confirm (Finish Section on last module) */}
      {finalSubmitConfirmModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-lg">
            <h2 className="text-lg font-bold text-gray-900 mb-2">
              Submit your {finalSubmitConfirmModal.modeLabel}{" "}
              {finalSubmitConfirmModal.examLabel}?
            </h2>
            <p className="mb-5 text-sm text-gray-600 leading-relaxed">
              {finalSubmitConfirmModal.unanswered > 0 ? (
                <>
                  You still have <strong>{finalSubmitConfirmModal.unanswered}</strong> unanswered
                  question{finalSubmitConfirmModal.unanswered > 1 ? "s" : ""}. Those will be marked
                  blank. You won&apos;t be able to change answers after submitting.
                </>
              ) : (
                <>
                  You&apos;ve reached the end. Submit to score your{" "}
                  <strong>
                    {finalSubmitConfirmModal.modeLabel} {finalSubmitConfirmModal.examLabel}
                  </strong>
                  . This can&apos;t be undone.
                </>
              )}
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={onFinalSubmitCancel}
                className="flex-1 px-4 py-2.5 bg-gray-100 text-gray-700 text-sm font-semibold rounded-xl cursor-pointer hover:bg-gray-200"
              >
                Keep reviewing
              </button>
              <button
                type="button"
                onClick={onFinalSubmitConfirm}
                className="flex-1 px-4 py-2.5 bg-[#7FB509] hover:bg-[#6a9a07] text-white text-sm font-bold rounded-xl cursor-pointer"
              >
                Yes, submit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Submitting overlay — blocks interaction while grading */}
      {submittingOverlay && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm px-6 py-10 text-center">
            <div className="w-10 h-10 border-4 border-[#7FB509] border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#5a8508] mb-1">
              {submittingOverlay.examLabel}
            </p>
            <h2 className="text-xl font-extrabold text-gray-900 mb-2">
              Submitting your {submittingOverlay.modeLabel}…
            </h2>
            <p className="text-sm text-gray-500 leading-relaxed">
              Scoring your answers. Please wait — this can take a few seconds.
            </p>
          </div>
        </div>
      )}
    </>
  );
}