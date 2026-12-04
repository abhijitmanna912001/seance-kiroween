# Requirements Document

> **Amended by `spirit-voices` (Group 2).** The board now spells one word and the spirit's paragraph is no longer shown anywhere. Everything about the Poetic_Reply, the Poetic_Reveal and the "The board spelled:" label is **superseded**, with the text kept for the record: Glossary terms Poetic_Reply, Apparition_Text, Poetic_Reveal, Reveal_Word, Reveal_Interval, Reveal_Duration; Requirement 3 (list sizes and categories, now 12 categories with 8+ entries); Requirement 6 (the server still sends `chunk` frames, the client ignores them); Requirements 8.8 to 8.10; Requirement 10; Requirements 11.3 to 11.5 (the label is now a visually hidden prefix, and the word is shown large in the log); Requirement 14.2; Requirement 16 (Skip now finishes only the board sequence). The `lib/board` reveal modules and their tests are kept but unused. The board answer, the sequence, the timing of the planchette, cancellation and reduced motion are **not** changed.

## Introduction

Today the planchette hops to every character of a 90 to 140 character spirit reply at 35 ms per character, which looks frantic. A real ouija board gives short answers, slowly. This feature splits each spirit reply into two layers. The first layer is a short Board_Answer that the planchette spells slowly: YES or NO for yes/no questions, one or two short words in the spirit's voice for other questions, and GOODBYE at closing. The second layer is the existing poetic reply. After the Board_Answer finishes, the client reveals the poetic reply word by word with a fade at its own calm pace, with no planchette movement. The client alone paces this reveal, so the server's per-chunk delay no longer affects what the user sees. YES and NO are chosen from a deterministic hash of the spirit, the question and the exchange count, so consecutive answers may repeat. Only word answers are protected from repeating the previous board answer. The feature also defines clean cancellation of all timers and the in-flight request.

The feature builds on `lib/board`, `lib/stream`, `lib/spirits`, `lib/session`, `lib/provider` and `components/seance`. It adds a Board_Frame to the NDJSON protocol, stores the Board_Answer on the Exchange, and adds one shared timing constants module. Sound (`.kiro/specs/seance-sound-design`, `lib/sound`), veil mechanics, the session store shape beyond one new field, and deployment are out of scope.

## Glossary

- **Board**: The ouija board UI in `components/seance` that renders letters, YES, NO and GOODBYE targets and the Planchette.
- **Planchette**: The movable pointer on the Board that glides to a target and rests on it.
- **Board_Answer**: The short answer the Planchette spells. It is either `YES`, `NO`, `GOODBYE`, or a Word_Answer.
- **Word_Answer**: A Board_Answer of one or two words, containing only the letters A to Z and spaces, with a total length of at most 12 characters including spaces.
- **Poetic_Reply**: *(superseded by `spirit-voices`, no longer rendered)* The existing spirit reply text, 90 to 140 characters, streamed as chunk frames.
- **Apparition_Text**: *(superseded by `spirit-voices`, no longer rendered)* The fading text presentation of the Poetic_Reply, as rendered by the existing apparition text component.
- **Poetic_Reveal**: *(superseded by `spirit-voices`, no longer rendered)* The client-paced display of the Poetic_Reply, one word at a time, each word fading in.
- **Reveal_Word**: *(superseded by `spirit-voices`, no longer rendered)* A maximal run of non-whitespace characters of the Poetic_Reply. A Reveal_Word is complete once a whitespace character follows it or the done frame has been received.
- **Reveal_Interval**: *(superseded by `spirit-voices`, no longer rendered)* The time between the starts of two consecutive Reveal_Words, computed from Board_Timing.
- **Reveal_Duration**: *(superseded by `spirit-voices`, no longer rendered)* The time from the first Reveal_Word starting to fade in to the last Reveal_Word being fully faded in.
- **Yes_No_Detector**: The pure function `isYesNoQuestion(question: string): boolean`.
- **Answer_Selector**: The deterministic function that produces the Board_Answer from the spirit, the question, the exchange count, the session status and the Previous_Board_Answer.
- **Normalized_Question**: The question text after trimming leading and trailing whitespace, converting to lowercase, removing every Unicode punctuation and symbol code point (general categories P and S), collapsing each run of whitespace to one space, and trimming again.
- **Answer_Hash**: A fixed, non-random 32-bit hash function (for example FNV-1a over the UTF-8 bytes) applied to the spirit id, the Normalized_Question and the exchange count, joined with a separator that cannot occur in the spirit id.
- **Previous_Board_Answer**: The `boardAnswer` of the most recent stored Exchange of the session, or no value when the session has no stored Exchange or that Exchange has no `boardAnswer`.
- **Answer_Category**: A question category (for example warning, place, time, person, or generic) that keys the per-spirit Word_Answer lists.
- **Answer_Lists**: The per-spirit, per-Answer_Category lists of Word_Answer values written in each spirit's voice.
- **Board_Frame**: A new NDJSON frame of type `board` that carries the Board_Answer, sent before any chunk frame.
- **Frame_Codec**: The `encodeFrame` and `decodeFrames` functions in `lib/stream/frames.ts`.
- **Exchange**: The stored record of one question and reply in the session, as defined in `lib/session/types.ts`.
- **Spirit_Log**: The list of past Exchanges displayed by the Seance UI.
- **Board_Timing**: The single shared constants module for all Planchette and dwell timing.
- **Glide**: One Planchette move from its current position to a target.
- **Dwell**: The time the Planchette rests on a letter after arriving, before moving to the next target.
- **Hesitation**: The slow wobble of the Planchette before its first Glide of a Board_Answer.
- **Word_Pause**: The pause inserted between the words of a two-word Word_Answer.
- **Board_Answer_Max_Duration**: The hard upper bound of 8000 ms on the total duration of a Board_Answer sequence, from the start of the Hesitation to the Planchette resting on the last Planchette_Target.
- **Sequence_Timing**: The per-answer Glide, Dwell, Word_Pause and Hesitation values computed by Board_Timing for one Board_Answer and the Reduced_Motion flag.
- **Planchette_Target**: The board position defined for a character (a letter A to Z, the space handled as a pause, or the words YES, NO and GOODBYE).
- **Reveal_Timer**: Any timer, animation frame or timeout that schedules a Reveal_Word.
- **Reduced_Motion**: The user setting `prefers-reduced-motion: reduce`.
- **Stream_Client**: The client code that reads the NDJSON response and renders frames as they arrive.
- **Skip**: The user action that finishes the running Board_Answer sequence immediately and shows the whole Poetic_Reply available so far immediately, as defined in Requirement 16.
- **Turn_Cancellation_Scope**: The single turn-level mechanism that owns every Planchette timer, Planchette animation, Reveal_Timer and the in-flight stream request of one question, and that cancels the timers and, for leaving the page or asking again, aborts the request.

## Requirements

### Requirement 1: Yes/no question detection

**User Story:** As a seance participant, I want the spirit to recognise when I ask a yes/no question, so that the board answers YES or NO.

#### Acceptance Criteria

1. WHEN the first word of a question, compared case-insensitively and after trimming leading whitespace and punctuation, is one of will, is, are, am, do, does, did, can, could, should, would, has, have, was or were, THE Yes_No_Detector SHALL return true.
2. WHEN the first word of a question is not in the list of Requirement 1.1, THE Yes_No_Detector SHALL return false.
3. THE Yes_No_Detector SHALL return a boolean without throwing for every input string, including the empty string, whitespace-only strings, strings of only punctuation, and strings containing emoji or other non-ASCII code points.
4. THE Yes_No_Detector SHALL match whole words only, so that a question beginning with "island" or "dozen" returns false.

### Requirement 2: Board answer for yes/no questions

**User Story:** As a seance participant, I want a yes/no question answered with YES or NO, so that the answer feels like a real board.

#### Acceptance Criteria

1. WHEN the Yes_No_Detector returns true for a question and the session is open, THE Answer_Selector SHALL produce a Board_Answer of exactly `YES` or exactly `NO`.
2. THE Answer_Selector SHALL choose YES when the Answer_Hash of the spirit id, the Normalized_Question and the exchange count is even, and NO when the Answer_Hash is odd.
3. THE Answer_Selector SHALL produce identical YES or NO answers for identical spirit id, Normalized_Question and exchange count, so that questions differing only in case, surrounding whitespace, repeated whitespace or punctuation produce the same answer for the same spirit and exchange count.
4. THE Answer_Selector SHALL permit consecutive YES or NO answers to repeat, and SHALL NOT alternate between YES and NO.
5. WHEN the Board_Answer is YES or NO, THE Board SHALL glide the Planchette to the YES or NO target respectively and rest the Planchette on that target.

### Requirement 3: Board answer for other questions

> *Partly superseded by `spirit-voices` Requirement 5: the lists now cover 12 categories, with at least 8 entries each (10 for `generic`) and a one-entry `own-name` list. Criteria 3.2 and 3.5 are replaced.*

**User Story:** As a seance participant, I want an open question answered with one or two eerie words, so that the board feels cryptic and in the spirit's voice.

#### Acceptance Criteria

1. WHEN the Yes_No_Detector returns false for a question and the session is open, THE Answer_Selector SHALL produce a Word_Answer.
2. THE Answer_Lists SHALL define, for every spirit in the spirit catalog and for every Answer_Category, at least 4 distinct Word_Answer values written in the voice of that spirit.
3. THE Answer_Lists SHALL contain only Word_Answer values that consist of the letters A to Z and single spaces, contain one or two words, have no leading or trailing space, and have a total length of at most 12 characters.
4. THE Answer_Selector SHALL select the Word_Answer deterministically from the spirit, the Answer_Category and the exchange count, so that identical inputs produce identical outputs.
5. THE Answer_Selector SHALL assign the Answer_Category from the question text using a deterministic rule, and SHALL assign the generic Answer_Category WHEN no other category matches.
6. THE Answer_Lists SHALL differ between spirits, so that at least one Word_Answer in each spirit's lists is absent from every other spirit's lists.

### Requirement 4: No repeated word answers

**User Story:** As a seance participant, I want the board never to give the same word twice in a row, so that the spirit does not seem broken.

#### Acceptance Criteria

1. WHEN the Board_Answer is a Word_Answer and the session has a Previous_Board_Answer, THE Answer_Selector SHALL produce a Word_Answer that differs from the Previous_Board_Answer.
2. WHEN the first selected Word_Answer equals the Previous_Board_Answer, THE Answer_Selector SHALL select the next distinct entry in the same Answer_Category list, wrapping to the start of the list after the last entry.
3. THE Answer_Selector SHALL exempt the Board_Answers YES, NO and GOODBYE from the rule of Requirement 4.1, so that YES, NO or GOODBYE MAY equal the Previous_Board_Answer.
4. WHEN a YES, NO or GOODBYE Board_Answer lies between two Word_Answers, THE Answer_Selector SHALL compare the later Word_Answer only with that YES, NO or GOODBYE (the Previous_Board_Answer), so that the two Word_Answers MAY be identical because they are not consecutive.
5. WHEN a session has no Previous_Board_Answer, THE Answer_Selector SHALL treat the Board_Answer as unconstrained by repetition.
6. WHEN the session holds the retained Exchange cap of 50 Exchanges, THE Answer_Selector SHALL derive the Previous_Board_Answer from the most recent stored Exchange.

### Requirement 5: Closing board answer

**User Story:** As a seance participant, I want the spirit to spell GOODBYE when the veil closes, so that the ending feels final.

#### Acceptance Criteria

1. WHEN the exchange brings the veil to 0 and the session becomes closing, THE Answer_Selector SHALL produce a Board_Answer of exactly `GOODBYE`.
2. WHEN the Board_Answer is GOODBYE, THE Board SHALL glide the Planchette to the GOODBYE target and rest the Planchette on that target.
3. WHEN the Board_Answer is GOODBYE, THE Answer_Selector SHALL exempt it from the no-repeat rule of Requirement 4, per Requirement 4.3.

### Requirement 6: Board frame in the stream protocol

> *Partly superseded by `spirit-voices` Requirement 10 (Route A): the `chunk` frames are still sent by the server and decoded, but the client ignores them. Criteria 6.5 to 6.7 about the board frame stay in force.*

**User Story:** As a developer, I want the board answer carried as its own frame, so that the client can start the planchette before the poetic reply arrives.

#### Acceptance Criteria

1. THE Frame_Codec SHALL support a Board_Frame of the shape `{ "type": "board", "answer": string }`.
2. WHEN the ask route streams a response, THE ask route SHALL send exactly one Board_Frame before the first chunk frame.
3. WHEN the ask route streams a response for a closing exchange, THE ask route SHALL send a Board_Frame whose answer is `GOODBYE` after the done frame and before the first chunk frame of the final segment. The done frame is the segment boundary: the reply segment runs from the stream opening to the done frame, and the final segment starts after the done frame.
4. THE Frame_Codec SHALL decode `encodeFrame(frame)` back to a frame equal to the original for every valid Board_Frame, chunk frame and done frame (round-trip property).
5. WHEN a decoded line has a Board_Frame whose answer is not `YES`, `NO`, `GOODBYE` or a Word_Answer, THE Stream_Client SHALL discard the answer and continue rendering the Poetic_Reply without a Planchette sequence.
6. IF the stream ends without a done frame, THEN THE Stream_Client SHALL report the stream as failed and SHALL show the existing error state, whether or not a Board_Frame was received.
7. IF a Board_Frame arrives after the first chunk frame of the same segment, THEN THE Stream_Client SHALL ignore that Board_Frame. THE Stream_Client SHALL accept a Board_Frame received before the done frame only as the reply segment's Board_Answer, SHALL accept a Board_Frame received after a done frame that announced a closing exchange only as the final segment's Board_Answer and only when its answer is `GOODBYE`, and SHALL ignore any other Board_Frame.

### Requirement 7: Planchette targets

**User Story:** As a developer, I want every board answer character to have a defined planchette position, so that the planchette never stalls or flies to an undefined place.

#### Acceptance Criteria

1. THE Board SHALL define a Planchette_Target for each letter A to Z, for YES, for NO and for GOODBYE.
2. WHEN a Board_Answer is a Word_Answer, THE Board SHALL map every letter of the Word_Answer to its Planchette_Target and SHALL treat each space as a Word_Pause.
3. WHEN a Board_Answer is YES, NO or GOODBYE, THE Board SHALL map the Board_Answer to one single Planchette_Target for the whole word instead of spelling letters.
4. THE Board SHALL NOT move the Planchette to any character of the Poetic_Reply.

### Requirement 8: Shared board timing

**User Story:** As a developer, I want all planchette and reveal timing in one module, so that I can tune the feel in one place.

#### Acceptance Criteria

1. THE Board_Timing SHALL export the constants for Glide duration, Dwell, Hesitation duration, Word_Pause duration, reduced-motion Dwell, Word_Interval, Word_Fade_Duration, Max_Reveal_Duration, Reduced_Reveal_Duration, Board_Answer_Max_Duration, minimum Glide, minimum Dwell and minimum Word_Pause, and THE Board and THE Seance UI SHALL import those constants instead of defining their own timing values.
2. THE Board_Timing SHALL set the Glide duration to 900 ms with a spring easing that overshoots the target slightly and settles on the target.
3. THE Board_Timing SHALL set the Dwell on each letter to 700 ms.
4. THE Board_Timing SHALL set the Hesitation to a slow wobble lasting between 600 ms and 1200 ms, and the Word_Pause to a duration longer than the Dwell.
5. THE Board SHALL complete the total Board_Answer sequence, from the Hesitation start to the Planchette resting on the last Planchette_Target, in at most Board_Answer_Max_Duration (8000 ms) for every Board_Answer (YES, NO, GOODBYE, or any Word_Answer of up to 12 characters including spaces), in both normal and Reduced_Motion modes.
6. THE Board SHALL NOT count the GOODBYE hold before the drift-off in the duration of Requirement 8.5, because that hold begins after the Board_Answer is finished.
7. THE Board_Timing SHALL NOT derive any Planchette or reveal timing from the server's per-chunk delay or from chunk arrival times.
8. *(Superseded by `spirit-voices`: the reveal is not rendered; the constants are kept, unused.)* THE Board_Timing SHALL set Word_Interval, the base Reveal_Interval, to 280 ms, Word_Fade_Duration to 600 ms, and Max_Reveal_Duration to 8000 ms.
9. *(Superseded by `spirit-voices`: the reveal is not rendered; the constants are kept, unused.)* THE Board_Timing SHALL set Reduced_Reveal_Duration to 500 ms, which is at most 1000 ms.
10. *(Superseded by `spirit-voices`: the reveal is not rendered; the constants are kept, unused.)* THE Board_Timing SHALL export a pure function that computes the Reveal_Interval and the Reveal_Duration from the number of Reveal_Words, as defined in Requirement 10.3.
11. WHEN the nominal total of the Sequence_Timing (Glide 900 ms, Dwell 700 ms, the Word_Pause, and the Hesitation of 600 ms to 1200 ms) is at most 8000 ms, THE Board_Timing SHALL use the nominal values.
12. WHEN the nominal total of the Sequence_Timing would exceed 8000 ms, THE Board_Timing SHALL scale the per-letter Glide, Dwell and Word_Pause down by one common factor, so that the total is at most 8000 ms.
13. THE Board_Timing SHALL NOT scale the Glide below a minimum Glide of 250 ms, the Dwell below a minimum Dwell of 200 ms, or the Word_Pause below a minimum Word_Pause of 300 ms.
14. THE Board_Timing SHALL NOT scale the Hesitation, and SHALL clamp the Hesitation to the range that keeps the total at most 8000 ms.
15. THE Board_Timing SHALL define the minimums of Requirement 8.13 so that the total is at most 8000 ms for the longest Word_Answer of 12 characters including spaces.
16. WHILE Reduced_Motion is active, THE Board_Timing SHALL compute the Sequence_Timing from the fixed values of Requirement 13, without Hesitation and without scaling, so that the total is at most 8000 ms.
17. THE Board_Timing SHALL export one pure function that computes the Sequence_Timing from a Board_Answer and the Reduced_Motion flag, and THE Board SHALL build the Planchette sequence and check the total duration by using that function only.

### Requirement 9: Board answer sequence

**User Story:** As a seance participant, I want the planchette to hesitate, glide and linger, so that it feels like an unseen hand is moving it.

#### Acceptance Criteria

1. WHEN a valid Board_Frame is received, THE Board SHALL start the Hesitation, then Glide to the first Planchette_Target.
2. WHEN the Planchette arrives at a letter target, THE Board SHALL hold the Dwell on that letter and glow the letter for the duration of the Dwell.
3. WHEN the Planchette finishes a word of a two-word Word_Answer, THE Board SHALL wait the Word_Pause before the Glide to the first letter of the next word.
4. WHEN the last Planchette_Target of the Board_Answer is reached, THE Board SHALL rest the Planchette on that target and mark the Board_Answer as finished.
5. WHEN a new Board_Frame is received while a previous sequence is still running, THE Board SHALL cancel the previous sequence and start the new sequence from the Planchette's current position.

### Requirement 10: Poetic reply after the board answer

> *Superseded by `spirit-voices` Requirement 9: there is no Poetic_Reveal, so none of the criteria below apply. They are kept for the record.*

**User Story:** As a seance participant, I want the poetic reply to appear slowly, word by word, after the board has spelled its answer, so that I read the short answer first and then the poem at a calm pace.

#### Acceptance Criteria

1. WHILE the Board_Answer sequence is running, THE Seance UI SHALL buffer received chunk frames of the Poetic_Reply without displaying any character of them.
2. WHEN the Board_Answer is marked finished, THE Seance UI SHALL start the Poetic_Reveal of the buffered Reveal_Words, each Reveal_Word fading in over Word_Fade_Duration, and SHALL start consecutive Reveal_Words one Reveal_Interval apart.
3. THE Board_Timing SHALL compute, for a reply of n Reveal_Words with n greater than 1, a Reveal_Interval of the smaller of Word_Interval and (Max_Reveal_Duration minus Word_Fade_Duration) divided by (n minus 1), and a Reveal_Duration of (n minus 1) times the Reveal_Interval plus Word_Fade_Duration. For n equal to 1 the Reveal_Duration SHALL equal Word_Fade_Duration, and for n equal to 0 the Reveal_Duration SHALL equal 0.
4. THE Seance UI SHALL complete the Poetic_Reveal of a complete reply within Max_Reveal_Duration of the first Reveal_Word starting, which holds for every reply of 90 to 140 characters and for every other text.
5. WHEN chunks arrive while the Poetic_Reveal is in progress, THE Seance UI SHALL reveal each further Reveal_Word no earlier than it is complete and no earlier than its scheduled start, and SHALL NOT start any Reveal_Word later than Max_Reveal_Duration minus Word_Fade_Duration after the first Reveal_Word started unless the Reveal_Word was not yet complete at that time.
6. WHEN the done frame has been received, or all chunks have already arrived, at the moment the Board_Answer is marked finished, THE Seance UI SHALL still reveal the Poetic_Reply word by word at the Reveal_Interval, and SHALL NOT display the Poetic_Reply all at once.
7. WHILE Reduced_Motion is active, THE Seance UI SHALL show each Reveal_Word without an animated fade and SHALL show every Reveal_Word of a complete reply within Reduced_Reveal_Duration of the Poetic_Reveal starting.
8. WHEN a valid Board_Frame was received, THE Seance UI SHALL NOT display any character of the Poetic_Reply before the Board_Answer is marked finished, including when every chunk frame and the done frame arrive before the first Glide begins.
9. THE Seance UI SHALL derive the start time of every Reveal_Word only from the start of the Poetic_Reveal and from Board_Timing, and SHALL NOT use the arrival times or spacing of chunk frames for visual pacing, so that a server that sends all chunks without delay and a server that delays each chunk produce identical reveal start times, provided each Reveal_Word is complete before its scheduled start.
10. IF a chunk frame arrives and no valid Board_Frame was received before it, THEN THE Seance UI SHALL NOT wait for a Board_Answer sequence and SHALL begin the Poetic_Reveal when the first Reveal_Word is complete, using the same Reveal_Interval, Word_Fade_Duration, Max_Reveal_Duration and Reduced_Motion behavior as Requirements 10.2 to 10.7.
11. WHILE the Poetic_Reveal is in progress, THE Planchette SHALL remain resting on the last Planchette_Target or return to its rest position, and SHALL NOT move per character.
12. WHEN the done frame is received before the Board_Answer is finished, THE Seance UI SHALL record the Exchange immediately and SHALL still hold the Poetic_Reply display until the Board_Answer is finished.
13. WHEN the closing final segment is streamed, THE Seance UI SHALL start the Poetic_Reveal of the final message after the GOODBYE sequence is finished.
14. WHEN the user submits a new question or leaves the page while a Board_Answer sequence or a Poetic_Reveal is running, THE Seance UI SHALL cancel it as specified in Requirement 15.
15. WHEN the closing final segment's Board_Frame and chunk frames arrive while the reply's Poetic_Reveal is still in progress, THE Seance UI SHALL hold the final segment's Board_Answer and final text until the reply's Poetic_Reveal has finished or been skipped, SHALL then play the GOODBYE sequence, and SHALL then start the Poetic_Reveal of the final message (Requirement 10.13).

### Requirement 11: Persisting the board answer on the exchange

> *Criteria 11.3 to 11.5 superseded by `spirit-voices` Requirement 7: the log shows the word, large, with a visually hidden "The board spelled: " prefix instead of a visible label. Criteria 11.1, 11.2 and 11.6 stay in force.*

**User Story:** As a seance participant, I want the board answer saved with each exchange, so that the log and a page reload show what the board spelled.

#### Acceptance Criteria

1. THE Exchange SHALL include a `boardAnswer` field of type string that holds the Board_Answer.
2. WHEN the ask route records an Exchange, THE Session_Store SHALL store the Board_Answer of that exchange in the `boardAnswer` field.
3. WHEN an Exchange has a non-empty `boardAnswer`, THE Spirit_Log SHALL display a label in the form "The board spelled: " followed by the Board_Answer.
4. WHEN the Seance page is reloaded, THE Spirit_Log SHALL display the "The board spelled" label for every stored Exchange that has a `boardAnswer`.
5. WHEN a stored Exchange has no `boardAnswer` because it was recorded before this feature, THE Spirit_Log SHALL display that Exchange without the label and without an error.
6. THE Session_Store SHALL keep every other field of the Session and Exchange types unchanged.

### Requirement 12: Provider compatibility

**User Story:** As a developer, I want the board answer to work with any spirit provider, so that the optional LLM provider does not change the board behavior.

#### Acceptance Criteria

1. THE Answer_Selector SHALL produce the Board_Answer without calling the network and without reading environment variables.
2. THE ask route SHALL compute the Board_Answer with the Answer_Selector regardless of which SpiritProvider is active.
3. WHEN the application runs with zero environment variables, THE ask route SHALL stream a Board_Frame and a Poetic_Reply from the scripted provider.

### Requirement 13: Reduced motion

**User Story:** As a user who prefers reduced motion, I want the planchette to jump instead of glide, so that the board does not cause discomfort.

#### Acceptance Criteria

1. WHILE Reduced_Motion is active, THE Board SHALL move the Planchette to each target without a spring animation and without the Hesitation wobble.
2. WHILE Reduced_Motion is active, THE Board SHALL use the reduced-motion Dwell from Board_Timing, a fixed value of at most 200 ms, for every letter and for the Word_Pause.
3. WHILE Reduced_Motion is active, THE Board SHALL show the letter glow as a static highlight instead of a pulsing glow.

### Requirement 14: Accessibility

> *Criterion 14.2 superseded by `spirit-voices` Requirement 8: the label is visually hidden. Criteria 14.1 and 14.3 stay in force.*

**User Story:** As a keyboard or screen reader user, I want to know what the board spelled, so that I do not depend on watching the planchette.

#### Acceptance Criteria

1. WHEN the Board_Answer is marked finished, THE Seance UI SHALL expose the Board_Answer text to assistive technology through a polite live region.
2. THE Spirit_Log label "The board spelled: " followed by the Board_Answer SHALL meet a contrast ratio of at least 4.5:1 against its background.
3. THE Seance UI SHALL keep every interactive control reachable and operable with the keyboard while a Board_Answer sequence is running.

### Requirement 15: Cleanup and cancellation

**User Story:** As a seance participant, I want leaving the page or asking a new question to stop everything cleanly, so that nothing keeps moving or running in the background.

#### Acceptance Criteria

1. WHEN the Seance UI unmounts, including on navigation away from the page, THE Turn_Cancellation_Scope SHALL cancel every pending Planchette timer, Planchette animation and Reveal_Timer, and SHALL abort the in-flight stream request.
2. WHEN the user submits a new question while a Board_Answer sequence, a Poetic_Reveal or a stream request is in progress, THE Turn_Cancellation_Scope SHALL cancel every pending Planchette timer, Planchette animation and Reveal_Timer, and SHALL abort the previous stream request, before the new request starts.
3. WHEN a new question starts, THE Seance UI SHALL start from a clean state, with the Planchette at its rest position, no Board_Answer in progress, no buffered chunks and no revealed words from the previous reply.
4. WHEN cancellation has completed, THE Seance UI SHALL execute no timer callback and perform no state update that originates from the cancelled sequence, reveal or request, and no timer SHALL remain scheduled.
5. IF a stream request is aborted by the Seance UI, THEN THE Seance UI SHALL NOT show the error state of Requirement 6.6.
6. WHEN the Seance route becomes hidden by Cache Components or the browser back-forward cache, THE Seance UI SHALL cancel every pending Planchette timer, Planchette animation and Reveal_Timer and abort the in-flight stream request, so that no timer runs while the route is hidden.
7. WHEN the Seance route becomes visible again after being hidden, THE Seance UI SHALL NOT resume a cancelled sequence or reveal, SHALL show the Exchanges already recorded in the session, and SHALL accept a new question that starts from the clean state of Requirement 15.3.
8. WHEN a new Board_Frame is received while a previous sequence is running, THE Seance UI SHALL cancel the previous sequence's timers and animations as in Requirement 15.4, consistent with Requirement 9.5.
9. WHEN a Skip occurs, THE Turn_Cancellation_Scope SHALL cancel every pending Planchette timer, Planchette animation and Reveal_Timer by the same timer-cancellation as in Requirements 15.1 and 15.2, and SHALL NOT abort the in-flight stream request.

### Requirement 16: Skipping the spelling and the reveal

> *Superseded by `spirit-voices` Requirement 9.4: Skip finishes the board sequence only, because no reply is revealed. Criteria about showing buffered reveal words no longer apply.*

**User Story:** As a seance participant, I want to skip the slow spelling and the word-by-word reveal, so that I can read the answer at once when I do not want to wait.

#### Acceptance Criteria

1. WHEN the user clicks or taps the Board while a Board_Answer sequence or a Poetic_Reveal is running, THE Seance UI SHALL Skip, which finishes the Board_Answer immediately and shows the whole Poetic_Reply available so far immediately.
2. WHEN a Skip occurs during a Board_Answer sequence, THE Board SHALL move the Planchette without animation to the final Planchette_Target of the Board_Answer and rest the Planchette on that target.
3. WHEN a Skip occurs during a Board_Answer sequence, THE Seance UI SHALL mark the Board_Answer as finished, so that the live region announcement of Requirement 14.1, the "The board spelled" label and the Poetic_Reveal gate of Requirement 10 behave exactly as after a natural finish.
4. WHEN a Skip occurs, THE Seance UI SHALL show every buffered and already-received Reveal_Word at once, without per-word delay and without a fade.
5. WHEN a Reveal_Word becomes complete after a Skip in the same turn, THE Seance UI SHALL show that Reveal_Word immediately, without delay and without a fade.
6. WHEN a Skip occurs, THE Turn_Cancellation_Scope SHALL cancel every pending Planchette timer, Planchette animation and Reveal_Timer through the same timer-cancellation as Requirement 15, so that no Planchette timer or Reveal_Timer scheduled before the Skip fires afterwards.
7. WHEN a Skip occurs, THE Seance UI SHALL keep the in-flight stream request running and SHALL keep the Poetic_Reply, so that, unlike leaving the page or asking again, the Skip aborts no request and discards no reply.
8. WHEN a Skip occurs while the Board_Answer is GOODBYE, THE Board SHALL move the Planchette to the GOODBYE target and SHALL start the drift-off immediately, without the GOODBYE hold.
9. WHEN a Skip occurs after a previous Skip in the same turn, THE Seance UI SHALL change nothing.
10. WHEN the user clicks or taps the Board while no Board_Answer sequence and no Poetic_Reveal is running, THE Seance UI SHALL change nothing.
11. THE Seance UI SHALL make the whole Board surface the click and tap target of the Skip.
12. WHILE a Board_Answer sequence or a Poetic_Reveal is running, THE Seance UI SHALL show a focusable Skip button that is reachable by keyboard and that performs the Skip when activated.
13. WHEN the user presses the Escape key while a Board_Answer sequence or a Poetic_Reveal is running, THE Seance UI SHALL perform the Skip.
14. WHILE Reduced_Motion is active, THE Seance UI SHALL perform the Skip with the same behavior as Requirements 16.1 to 16.10.
15. THE Seance UI SHALL keep the stored Exchange and the Board_Answer unchanged by a Skip.
16. WHEN a Skip occurs, THE Board SHALL report at most one Planchette move and at most one glow to the actuator, so that the sound design plays no burst of sounds.

### Requirement 17: Correctness properties

**User Story:** As a developer, I want property-based tests for the board logic, so that edge cases are caught automatically.

#### Acceptance Criteria

1. FOR ALL strings, THE Yes_No_Detector SHALL return a boolean without throwing (totality property).
2. FOR ALL spirits, questions, exchange counts and Previous_Board_Answers, THE Answer_Selector SHALL produce a Board_Answer that is `YES`, `NO`, `GOODBYE`, or a string of the letters A to Z and spaces with a length from 1 to 12 characters.
3. FOR ALL sessions simulated over a sequence of open exchanges, THE Answer_Selector SHALL produce a Word_Answer that differs from the Previous_Board_Answer, and SHALL produce no two consecutive identical Word_Answers. THE property SHALL NOT constrain YES, NO or GOODBYE, which MAY repeat, and SHALL accept a Word_Answer that equals an earlier Word_Answer separated from it by a YES, NO or GOODBYE.
4. FOR ALL spirits, questions and exchange counts, THE Answer_Selector SHALL produce the same YES or NO answer when called twice with the same inputs, and the same answer for two questions with the same Normalized_Question (determinism and normalization invariance).
5. FOR ALL valid Board_Frames, THE Frame_Codec SHALL satisfy `decodeFrames(encode(frame))` equals the original frame, and THE existing frame round-trip property test SHALL be extended to include Board_Frames in the generator.
6. FOR ALL Board_Answers produced by the Answer_Selector, THE Board SHALL map every character, other than a space, to a defined Planchette_Target.
7. FOR ALL Board_Answers the Board can produce and for both values of the Reduced_Motion flag, THE Sequence_Timing function SHALL compute a total sequence duration of at most 8000 ms, every scaled value SHALL be at least its minimum (Glide 250 ms, Dwell 200 ms, Word_Pause 300 ms), and scaling SHALL NOT produce a value larger than its nominal value.
8. FOR ALL texts, including replies of 90 to 140 characters and arbitrary strings, THE Board_Timing SHALL compute a Reveal_Duration of at most Max_Reveal_Duration, a Reveal_Interval of at most Word_Interval, and, under Reduced_Motion, a reveal time of at most Reduced_Reveal_Duration.
9. FOR ALL replies and all partitions of the reply into chunk frames, THE Seance UI, under fake timers, SHALL produce identical Reveal_Word start times when every Reveal_Word is complete before its scheduled start (pacing independence), and SHALL display no character of the Poetic_Reply before the Board_Answer is marked finished when a valid Board_Frame was received.
10. FOR ALL interleavings of start, submit, unmount and hide events, THE Seance UI, under fake timers, SHALL have zero pending timers after cancellation, SHALL invoke no callback and SHALL perform no state update after cancellation, and SHALL have aborted the in-flight request.
11. FOR ALL Board_Answers, replies and Skip times, THE Seance UI, under fake timers, SHALL fire no Planchette timer or Reveal_Timer scheduled before the Skip after the Skip, SHALL reach a final displayed state equal to the state after a natural finish, and SHALL change nothing on a second Skip.
12. THE test suite SHALL use Vitest with fast-check, with at least 100 runs for each property.

## Out of Scope

- Any change to `.kiro/specs/seance-sound-design` or `lib/sound`.
- Changes to veil mechanics or veil thickness calculation.
- Session store changes other than adding the `boardAnswer` field to Exchange.
- Deployment, Dockerfile and `fly.toml`.
- An LLM-generated Board_Answer.
