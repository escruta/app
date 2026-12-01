import { motion, AnimatePresence } from "motion/react";
import { useState } from "react";

import { CheckIcon, CloseIcon, ChevronIcon, RestartIcon } from "@/components/icons";
import { Button, IconButton, Tooltip } from "@/components/ui";
import { useAccessibility, useLearningSignal } from "@/hooks";
import type { QuestionnaireResponse, Question } from "@/interfaces";
import { cn } from "@/lib/utils";

interface QuestionnaireViewerProps {
  data: QuestionnaireResponse;
  notebookId?: string;
  className?: string;
}

interface QuestionState {
  answered: boolean;
  selectedOption: number | null;
  selectedBoolean: boolean | null;
  textAnswer: string;
  isCorrect: boolean | null;
  showExplanation: boolean;
}

const slideVariants = {
  enter: (direction: number) => ({
    x: direction === 0 ? 0 : direction > 0 ? 40 : -40,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction === 0 ? 0 : direction < 0 ? 40 : -40,
    opacity: 0,
  }),
};

export function QuestionnaireViewer({ data, notebookId, className }: QuestionnaireViewerProps) {
  const { questions = [] } = data;

  const { effectiveReducedMotion } = useAccessibility();
  const { recordSignal } = useLearningSignal(notebookId);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [direction, setDirection] = useState(0);
  const [showResults, setShowResults] = useState(false);

  const [questionStates, setQuestionStates] = useState<QuestionState[]>(
    questions.map(() => ({
      answered: false,
      selectedOption: null,
      selectedBoolean: null,
      textAnswer: "",
      isCorrect: null,
      showExplanation: false,
    })),
  );

  const totalQuestions = questions.length;
  const currentState = questionStates[currentIndex];

  function updateQuestionState(index: number, updates: Partial<QuestionState>) {
    setQuestionStates((prev) =>
      prev.map((state, i) => (i === index ? { ...state, ...updates } : state)),
    );
  }

  function handleMultipleChoiceSelect(optionIndex: number) {
    const question = questions[currentIndex];
    const isCorrect = optionIndex === question.correctAnswerIndex;

    updateQuestionState(currentIndex, {
      answered: true,
      selectedOption: optionIndex,
      isCorrect,
      showExplanation: true,
    });

    if (question?.question) {
      void recordSignal({
        source: "QUESTIONNAIRE",
        outcome: isCorrect ? "MASTERED" : "STRUGGLING",
        topic: question.question,
      });
    }
  }

  function handleTrueFalseSelect(selected: boolean) {
    const question = questions[currentIndex];
    const isCorrect = selected === question.correctAnswerBoolean;

    updateQuestionState(currentIndex, {
      answered: true,
      selectedBoolean: selected,
      isCorrect,
      showExplanation: true,
    });

    if (question?.question) {
      void recordSignal({
        source: "QUESTIONNAIRE",
        outcome: isCorrect ? "MASTERED" : "STRUGGLING",
        topic: question.question,
      });
    }
  }

  function handleShortAnswerSubmit() {
    updateQuestionState(currentIndex, {
      answered: true,
      showExplanation: true,
    });
  }

  function handleShortAnswerSelfGrade(understood: boolean) {
    const question = questions[currentIndex];
    updateQuestionState(currentIndex, {
      isCorrect: understood,
    });
    if (question?.question) {
      void recordSignal({
        source: "QUESTIONNAIRE",
        outcome: understood ? "MASTERED" : "STRUGGLING",
        topic: question.question,
      });
    }
  }

  function handleTextChange(text: string) {
    updateQuestionState(currentIndex, {
      textAnswer: text,
    });
  }

  function handleNext() {
    if (currentIndex < totalQuestions - 1) {
      setDirection(1);
      setCurrentIndex((prev) => prev + 1);
    }
  }

  function handlePrev() {
    if (currentIndex > 0) {
      setDirection(-1);
      setCurrentIndex((prev) => prev - 1);
    }
  }

  function calculateScore() {
    const answeredQuestions = questionStates.filter((s) => s.answered);
    const correctAnswers = questionStates.filter((s) => s.isCorrect === true);
    return {
      answered: answeredQuestions.length,
      correct: correctAnswers.length,
      total: totalQuestions,
    };
  }

  function resetQuiz() {
    setQuestionStates(
      questions.map(() => ({
        answered: false,
        selectedOption: null,
        selectedBoolean: null,
        textAnswer: "",
        isCorrect: null,
        showExplanation: false,
      })),
    );
    setShowResults(false);
    setDirection(-1);
    setCurrentIndex(0);
  }

  const score = calculateScore();
  const progressPercentage = score.total > 0 ? (score.answered / score.total) * 100 : 0;
  const correctPercentage = score.total > 0 ? (score.correct / score.total) * 100 : 0;

  if (!questions || questions.length === 0) {
    return (
      <div className="flex items-center justify-center p-8 text-gray-500 dark:text-gray-400">
        No questions to show yet.
      </div>
    );
  }

  return (
    <div className={cn("flex h-full flex-col", className)}>
      <div className="flex shrink-0 flex-col gap-3 border-b border-gray-200 px-6 py-4 dark:border-gray-800">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="flex flex-col">
              <span className="text-xs font-medium text-gray-500 dark:text-gray-400">Progress</span>
              <span className="text-sm font-semibold text-gray-900 tabular-nums dark:text-gray-100">
                {score.answered} / {score.total}
              </span>
            </div>

            <div className="h-8 w-px bg-gray-200 dark:bg-gray-800" />

            <div className="flex flex-col">
              <span className="text-xs font-medium text-gray-500 dark:text-gray-400">Correct</span>
              <div className="flex items-center gap-1.5">
                <CheckIcon className="size-3 text-green-600 dark:text-green-400" />
                <span className="text-sm font-semibold text-green-600 tabular-nums dark:text-green-400">
                  {score.correct}
                </span>
              </div>
            </div>
          </div>

          {score.answered > 0 && (
            <Tooltip text="Restart quiz" position="bottom">
              <IconButton
                icon={<RestartIcon />}
                variant="ghost"
                size="xs"
                onClick={resetQuiz}
                ariaLabel="Restart quiz"
              />
            </Tooltip>
          )}
        </div>

        <div className="relative h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
          <motion.div
            className="absolute inset-y-0 left-0 bg-blue-500"
            initial={false}
            animate={{ width: `${progressPercentage}%` }}
            transition={
              effectiveReducedMotion ? { duration: 0 } : { duration: 0.3, ease: "easeOut" }
            }
          />
          <motion.div
            className="absolute inset-y-0 left-0 bg-green-500"
            initial={false}
            animate={{ width: `${correctPercentage}%` }}
            transition={
              effectiveReducedMotion ? { duration: 0 } : { duration: 0.3, ease: "easeOut" }
            }
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        <div className="mx-auto max-w-3xl px-6 py-4">
          <AnimatePresence mode="wait">
            {showResults ? (
              <motion.div
                key="results"
                initial={effectiveReducedMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={effectiveReducedMotion ? undefined : { opacity: 0, y: -12 }}
                transition={
                  effectiveReducedMotion ? { duration: 0 } : { duration: 0.25, ease: "easeOut" }
                }
                className="flex flex-col gap-4"
              >
                <div className="rounded-xs border border-gray-200 bg-gray-50 p-4 dark:border-gray-800 dark:bg-gray-900">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">
                      Results
                    </p>
                    <span className="text-xs text-gray-500 dark:text-gray-400">
                      {Math.round((score.correct / score.total) * 100)}% accuracy
                    </span>
                  </div>

                  <div className="relative mb-3 h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
                    <motion.div
                      className="absolute inset-y-0 left-0 rounded-full bg-green-500"
                      initial={effectiveReducedMotion ? false : { width: 0 }}
                      animate={{
                        width: `${(score.correct / score.total) * 100}%`,
                      }}
                      transition={
                        effectiveReducedMotion
                          ? { duration: 0 }
                          : {
                              duration: 0.6,
                              ease: "easeOut",
                              delay: 0.2,
                            }
                      }
                    />
                  </div>

                  <div className="flex gap-4 text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="size-2 rounded-full bg-green-500" />
                      <span className="text-gray-600 dark:text-gray-300">
                        {score.correct} correct
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="size-2 rounded-full bg-red-500" />
                      <span className="text-gray-600 dark:text-gray-300">
                        {score.answered - score.correct} incorrect
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex justify-center">
                  <Button variant="primary" onClick={resetQuiz}>
                    Try again
                  </Button>
                </div>
              </motion.div>
            ) : (
              <AnimatePresence initial={false} custom={direction} mode="wait">
                <motion.div
                  key={currentIndex}
                  custom={direction}
                  variants={effectiveReducedMotion ? undefined : slideVariants}
                  initial={effectiveReducedMotion ? false : "enter"}
                  animate={effectiveReducedMotion ? { opacity: 1, x: 0 } : "center"}
                  exit={effectiveReducedMotion ? undefined : "exit"}
                  transition={
                    effectiveReducedMotion
                      ? { duration: 0 }
                      : {
                          x: { duration: 0.2, ease: "easeOut" },
                          opacity: { duration: 0.15 },
                        }
                  }
                >
                  <QuestionContent
                    question={questions[currentIndex]}
                    questionNumber={currentIndex + 1}
                    totalQuestions={totalQuestions}
                    state={currentState}
                    onMultipleChoiceSelect={handleMultipleChoiceSelect}
                    onTrueFalseSelect={handleTrueFalseSelect}
                    onShortAnswerSubmit={handleShortAnswerSubmit}
                    onShortAnswerSelfGrade={handleShortAnswerSelfGrade}
                    onTextChange={handleTextChange}
                  />
                </motion.div>
              </AnimatePresence>
            )}
          </AnimatePresence>
        </div>
      </div>

      {!showResults && (
        <div className="shrink-0 border-t border-gray-200 px-6 py-3 dark:border-gray-800">
          <div className="mx-auto grid max-w-3xl grid-cols-[1fr_auto_1fr] items-center">
            <div className="flex justify-start">
              <Tooltip text="Previous question" position="top">
                <IconButton
                  icon={<ChevronIcon direction="left" className="size-4" />}
                  variant="secondary"
                  size="sm"
                  onClick={handlePrev}
                  disabled={currentIndex === 0}
                  ariaLabel="Previous question"
                />
              </Tooltip>
            </div>

            <div className="flex items-center justify-center">
              <div className="flex items-center gap-1">
                {questions.map((_, idx) => (
                  <button
                    type="button"
                    key={idx}
                    onClick={() => {
                      setDirection(idx > currentIndex ? 1 : -1);
                      setCurrentIndex(idx);
                    }}
                    className="group cursor-pointer rounded-xs p-0.5 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:focus-visible:ring-blue-400"
                    aria-label={`Go to question ${idx + 1}`}
                  >
                    <div
                      className={cn(
                        "size-1.25 rounded-full transition-all duration-200",
                        idx === currentIndex
                          ? questionStates[idx].isCorrect === true
                            ? "scale-125 bg-green-500 ring-2 ring-green-500/30"
                            : questionStates[idx].isCorrect === false
                              ? "scale-125 bg-red-500 ring-2 ring-red-500/30"
                              : "scale-125 bg-blue-500 ring-2 ring-blue-500/30"
                          : questionStates[idx].isCorrect === true
                            ? "bg-green-500"
                            : questionStates[idx].isCorrect === false
                              ? "bg-red-500"
                              : questionStates[idx].answered
                                ? "bg-blue-500"
                                : "bg-gray-300 group-hover:bg-gray-400 dark:bg-gray-600 dark:group-hover:bg-gray-500",
                      )}
                    />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end">
              {currentState.answered ? (
                <motion.div
                  initial={effectiveReducedMotion ? false : { opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={
                    effectiveReducedMotion ? { duration: 0 } : { duration: 0.2, ease: "easeOut" }
                  }
                >
                  {score.answered === score.total ? (
                    <Button variant="primary" size="sm" onClick={() => setShowResults(true)}>
                      Show results
                    </Button>
                  ) : currentIndex < totalQuestions - 1 ? (
                    <Button variant="primary" size="sm" onClick={handleNext}>
                      Next
                    </Button>
                  ) : null}
                </motion.div>
              ) : (
                <Tooltip text="Next question" position="top">
                  <IconButton
                    icon={<ChevronIcon direction="right" className="size-4" />}
                    variant="secondary"
                    size="sm"
                    onClick={handleNext}
                    disabled={currentIndex === totalQuestions - 1}
                    ariaLabel="Next question"
                  />
                </Tooltip>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface QuestionContentProps {
  question: Question;
  questionNumber: number;
  totalQuestions: number;
  state: QuestionState;
  onMultipleChoiceSelect: (optionIndex: number) => void;
  onTrueFalseSelect: (selected: boolean) => void;
  onShortAnswerSubmit: () => void;
  onShortAnswerSelfGrade: (understood: boolean) => void;
  onTextChange: (text: string) => void;
}

function QuestionContent({
  question,
  questionNumber,
  totalQuestions,
  state,
  onMultipleChoiceSelect,
  onTrueFalseSelect,
  onShortAnswerSubmit,
  onShortAnswerSelfGrade,
  onTextChange,
}: QuestionContentProps) {
  const { effectiveReducedMotion } = useAccessibility();
  const typeLabel = {
    multiple_choice: "Multiple Choice",
    true_false: "True/False",
    short_answer: "Short Answer",
  }[question.type];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-xs text-sm font-medium transition-colors duration-200",
            state.answered
              ? state.isCorrect === true
                ? "bg-green-100 text-green-600 dark:bg-green-900/50 dark:text-green-300"
                : state.isCorrect === false
                  ? "bg-red-100 text-red-600 dark:bg-red-900/50 dark:text-red-300"
                  : "bg-blue-100 text-blue-600 dark:bg-blue-900/50 dark:text-blue-300"
              : "bg-blue-100 text-blue-600 dark:bg-blue-900/50 dark:text-blue-300",
          )}
        >
          {questionNumber}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-medium tracking-wider text-gray-400 uppercase dark:text-gray-500">
              {typeLabel}
            </span>
            <span className="text-[10px] text-gray-300 dark:text-gray-600">•</span>
            <span className="text-[10px] font-medium text-gray-400 dark:text-gray-500">
              {questionNumber} of {totalQuestions}
            </span>
          </div>
          <p className="mt-1 leading-relaxed text-gray-800 dark:text-gray-100">
            {question.question}
          </p>
        </div>
        <AnimatePresence>
          {state.answered && state.isCorrect !== null && (
            <motion.span
              initial={effectiveReducedMotion ? false : { opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={
                effectiveReducedMotion ? { duration: 0 } : { duration: 0.15, ease: "easeOut" }
              }
              className={cn(
                "flex shrink-0 items-center gap-1 rounded-xs px-2 py-1 text-xs font-medium",
                state.isCorrect
                  ? "bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300"
                  : "bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300",
              )}
            >
              {state.isCorrect ? (
                <>
                  <CheckIcon className="size-3" />
                  Correct
                </>
              ) : (
                <>
                  <CloseIcon className="size-3" />
                  Incorrect
                </>
              )}
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <div>
        {question.type === "multiple_choice" && question.options && (
          <div className="flex flex-col gap-2">
            {question.options.map((option, oIndex) => (
              <button
                type="button"
                key={oIndex}
                onClick={() => !state.answered && onMultipleChoiceSelect(oIndex)}
                disabled={state.answered}
                className={cn(
                  "group/option rounded-xs border p-3 text-left transition-colors duration-150 focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/25 focus-visible:outline-none dark:focus-visible:border-blue-400 dark:focus-visible:ring-blue-400/25",
                  state.answered
                    ? oIndex === question.correctAnswerIndex
                      ? "border-green-400 bg-green-50 dark:border-green-500 dark:bg-green-900/30"
                      : oIndex === state.selectedOption
                        ? "border-red-400 bg-red-50 dark:border-red-500 dark:bg-red-900/30"
                        : "border-gray-200 opacity-40 dark:border-gray-800"
                    : "cursor-pointer border-gray-200 bg-white hover:border-blue-300 hover:bg-blue-50/50 dark:border-gray-700 dark:bg-gray-900 dark:hover:border-blue-500 dark:hover:bg-blue-950/30",
                )}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={cn(
                      "flex size-6 items-center justify-center rounded-xs border text-xs font-medium transition-colors duration-150",
                      state.answered && oIndex === question.correctAnswerIndex
                        ? "border-green-500 bg-green-500 text-white"
                        : state.answered && oIndex === state.selectedOption
                          ? "border-red-500 bg-red-500 text-white"
                          : "border-gray-300 text-gray-500 group-hover/option:border-blue-400 group-hover/option:text-blue-500 dark:border-gray-600 dark:text-gray-400 dark:group-hover/option:border-blue-500",
                    )}
                  >
                    {state.answered && oIndex === question.correctAnswerIndex ? (
                      <CheckIcon className="size-3.5" />
                    ) : state.answered && oIndex === state.selectedOption ? (
                      <CloseIcon className="size-3.5" />
                    ) : (
                      String.fromCharCode(65 + oIndex)
                    )}
                  </span>
                  <span
                    className={cn(
                      "text-sm transition-colors duration-150",
                      state.answered && oIndex === question.correctAnswerIndex
                        ? "font-medium text-green-700 dark:text-green-300"
                        : state.answered && oIndex === state.selectedOption
                          ? "text-red-700 dark:text-red-300"
                          : "text-gray-700 dark:text-gray-200",
                    )}
                  >
                    {option}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}

        {question.type === "true_false" && (
          <div className="flex gap-3">
            {[true, false].map((value) => (
              <button
                type="button"
                key={String(value)}
                onClick={() => !state.answered && onTrueFalseSelect(value)}
                disabled={state.answered}
                className={cn(
                  "flex-1 rounded-xs border p-3 text-sm font-medium transition-colors duration-150 focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/25 focus-visible:outline-none dark:focus-visible:border-blue-400 dark:focus-visible:ring-blue-400/25",
                  state.answered
                    ? value === question.correctAnswerBoolean
                      ? "border-green-400 bg-green-50 text-green-700 dark:border-green-500 dark:bg-green-900/30 dark:text-green-300"
                      : value === state.selectedBoolean
                        ? "border-red-400 bg-red-50 text-red-700 dark:border-red-500 dark:bg-red-900/30 dark:text-red-300"
                        : "border-gray-200 text-gray-500 opacity-40 dark:border-gray-800 dark:text-gray-400"
                    : "cursor-pointer border-gray-200 bg-white text-gray-700 hover:border-blue-300 hover:bg-blue-50/50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:border-blue-500 dark:hover:bg-blue-950/30",
                )}
              >
                <div className="flex items-center justify-center gap-2">
                  {state.answered && value === question.correctAnswerBoolean && (
                    <CheckIcon className="size-3.5" />
                  )}
                  {state.answered &&
                    value === state.selectedBoolean &&
                    value !== question.correctAnswerBoolean && <CloseIcon className="size-3.5" />}
                  {value ? "True" : "False"}
                </div>
              </button>
            ))}
          </div>
        )}

        {question.type === "short_answer" && (
          <div>
            <textarea
              value={state.textAnswer}
              onChange={(e) => onTextChange(e.target.value)}
              disabled={state.answered}
              placeholder="Type your answer..."
              className={cn(
                "w-full resize-none rounded-xs border border-gray-300 bg-white p-3 text-sm text-gray-900 shadow-xs transition-[border-color,box-shadow] duration-150 placeholder:text-gray-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:placeholder:text-gray-500 dark:focus:border-blue-400 dark:focus:ring-blue-400/20",
                !state.answered && "hover:border-gray-400 dark:hover:border-gray-600",
                state.answered && "cursor-not-allowed bg-gray-50 opacity-50 dark:bg-gray-950",
              )}
              rows={3}
            />
            {!state.answered && (
              <div className="mt-2 flex justify-end">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={onShortAnswerSubmit}
                  disabled={!state.textAnswer.trim()}
                >
                  Check answer
                </Button>
              </div>
            )}
            <AnimatePresence>
              {state.answered && question.sampleAnswer && (
                <motion.div
                  initial={effectiveReducedMotion ? false : { opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  transition={
                    effectiveReducedMotion ? { duration: 0 } : { duration: 0.25, ease: "easeOut" }
                  }
                  className="overflow-hidden"
                >
                  <div className="mt-3 rounded-xs border border-blue-200 bg-blue-50 p-3 dark:border-blue-700 dark:bg-blue-900/20">
                    <p className="mb-1 text-[10px] font-medium tracking-wider text-blue-600 uppercase dark:text-blue-400">
                      Sample answer
                    </p>
                    <p className="text-sm leading-relaxed text-gray-700 dark:text-gray-200">
                      {question.sampleAnswer}
                    </p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            {state.answered && state.isCorrect === null && (
              <div className="mt-3 flex items-center justify-end gap-2">
                <span className="text-xs text-gray-500 dark:text-gray-400">How did you do?</span>
                <Button variant="secondary" size="sm" onClick={() => onShortAnswerSelfGrade(false)}>
                  Needs review
                </Button>
                <Button
                  variant="success"
                  size="sm"
                  icon={<CheckIcon />}
                  onClick={() => onShortAnswerSelfGrade(true)}
                >
                  Got it
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      <AnimatePresence>
        {state.showExplanation && question.explanation && (
          <motion.div
            initial={effectiveReducedMotion ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            transition={
              effectiveReducedMotion ? { duration: 0 } : { duration: 0.25, ease: "easeOut" }
            }
            className="overflow-hidden"
          >
            <div className="rounded-xs border border-blue-200 bg-blue-50 p-3 dark:border-blue-700 dark:bg-blue-900/20">
              <p className="mb-1 text-[10px] font-medium tracking-wider text-blue-600 uppercase dark:text-blue-400">
                Explanation
              </p>
              <p className="text-sm leading-relaxed text-gray-700 dark:text-gray-200">
                {question.explanation}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
