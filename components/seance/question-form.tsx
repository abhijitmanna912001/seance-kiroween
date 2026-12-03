"use client"

import { useState, type FormEvent } from "react"
import { PaperPlaneRight, WarningCircle } from "@phosphor-icons/react"

import { useSeanceStream } from "@/components/seance/seance-stream-context"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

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
      className="flex flex-col gap-2"
      aria-label="Ask the spirit"
    >
      <div className="flex items-center gap-2">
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
          aria-describedby={validation ? "question-validation" : undefined}
          maxLength={280}
        />
        <Button type="submit" disabled={disabled}>
          <PaperPlaneRight aria-hidden="true" data-icon="inline-start" />
          Ask
        </Button>
      </div>
      <p
        id="question-validation"
        role="alert"
        className="flex min-h-5 items-center gap-2 text-sm text-destructive"
      >
        {validation ? (
          <>
            <WarningCircle aria-hidden="true" className="size-4" />
            {validation}
          </>
        ) : null}
      </p>
    </form>
  )
}
