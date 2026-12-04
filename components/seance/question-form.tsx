"use client"

import { useState, type FormEvent } from "react"
import { PaperPlaneRight, WarningCircle } from "@phosphor-icons/react"

import { useSeanceStream } from "@/components/seance/seance-stream-context"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

const MAX_QUESTION_LENGTH = 280
const COUNTER_FROM = 200
const COUNTER_WARN_AT = 20
const EMPTY_MESSAGE = "Speak a question before the spirit can answer."

export function QuestionForm() {
  const { busy, error, sessionStatus, ask } = useSeanceStream()
  const [value, setValue] = useState("")
  const [validation, setValidation] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [wasBusy, setWasBusy] = useState(busy)

  // When the reply this form asked for completes, clear the input. A failed
  // reply keeps the question so it can be asked again.
  if (wasBusy !== busy) {
    setWasBusy(busy)
    if (!busy && submitted) {
      setSubmitted(false)
      if (!error) setValue("")
    }
  }

  const remaining = MAX_QUESTION_LENGTH - value.length
  const showCounter = value.length >= COUNTER_FROM
  const sessionEnded = sessionStatus !== "open"
  const disabled = busy || sessionEnded

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (disabled) return
    const question = value.trim()
    if (question.length === 0) {
      setValidation(EMPTY_MESSAGE)
      return
    }
    setValidation(null)
    setSubmitted(true)
    void ask(question)
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="relative z-30 flex flex-col gap-2"
      aria-label="Ask the spirit"
    >
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 rounded-lg bg-card/50 px-3">
          <Input
            type="text"
            name="question"
            value={value}
            onChange={(event) => {
              setValue(event.target.value)
              if (validation) setValidation(null)
            }}
            disabled={disabled}
            autoComplete="off"
            placeholder="Ask the spirit a question…"
            aria-label="Your question for the spirit"
            aria-invalid={validation ? true : undefined}
            aria-describedby={
              [
                validation ? "question-validation" : null,
                showCounter ? "question-count" : null,
              ]
                .filter(Boolean)
                .join(" ") || undefined
            }
            maxLength={MAX_QUESTION_LENGTH}
          />
        </div>
        <Button type="submit" disabled={disabled}>
          <PaperPlaneRight aria-hidden="true" data-icon="inline-start" />
          Ask
        </Button>
      </div>
      <div className="flex min-h-5 items-start justify-between gap-3">
        <p
          id="question-validation"
          role="alert"
          className="flex items-center gap-2 text-sm text-destructive"
        >
          {validation ? (
            <>
              <WarningCircle aria-hidden="true" className="size-4" />
              {validation}
            </>
          ) : null}
        </p>
        {showCounter ? (
          <p
            id="question-count"
            className={
              remaining <= COUNTER_WARN_AT
                ? "ml-auto text-xs whitespace-nowrap text-destructive tabular-nums"
                : "ml-auto text-xs whitespace-nowrap text-muted-foreground tabular-nums"
            }
          >
            {value.length} of {MAX_QUESTION_LENGTH} characters
            <span className="sr-only">, {remaining} left</span>
          </p>
        ) : null}
      </div>
    </form>
  )
}
