# Requirements Document

## Introduction

Séance is a haunted, Halloween-themed Next.js web app. A visitor passes through a landing Veil screen, chooses one of three Spirits, and then asks questions on a ouija-style Board. The chosen Spirit answers in character, and the reply streams onto the Board one character at a time. A Spirit_Log lists the past exchanges of the current Session, and a Veil_Meter shows how thin the veil has become as the Séance continues.

Deployment assumption: the app runs on a single long-lived server host (one Node.js process that stays up between requests). In-memory Sessions are acceptable under this assumption. Serverless or multi-instance deployments are out of scope. Because Server Components cannot set cookies, the Session cookie is set only in Route_Handlers.

When the Veil_Thickness reaches 0, the séance closes with a Final_Message from the Spirit. The Final_Message is streamed to the Board character by character through the same SpiritProvider, Route_Handler, ReadableStream, and Stream_Chunker path as every other reply, in the same response stream that delivers the reply that brought the veil to 0. Further questions are rejected and the question input is disabled until the visitor chooses "Begin a new séance". That choice removes the closed Session and returns the visitor to the Veil_Screen, where the visitor chooses a Spirit again (the Spirit is not carried over), and the selection creates a fresh Session.

Replies come from a SpiritProvider interface. The default implementation, ScriptedSpiritProvider, is deterministic and uses no network. A Route_Handler streams the reply to the browser. Session state lives in server memory only. Accounts, payments, databases, and real LLM integration are out of scope. The SpiritProvider interface is the only extension point for a future LLM.

The app follows the repository steering files: Next.js 16 App Router with Server Components by default, Tailwind CSS v4, shadcn/ui, and the Prettier and ESLint conventions. Test tooling (Vitest and fast-check) is installed before any feature code is written.

## Glossary

- **Seance_App**: The Séance Next.js web application as a whole.
- **Veil_Screen**: The landing screen where the visitor picks a Spirit.
- **Seance_Screen**: The screen containing the Board, the question input, the Spirit_Log, and the Veil_Meter.
- **Board**: The ouija-style visual surface on the Seance_Screen on which the streamed reply is displayed.
- **Spirit**: A selectable character with a name, an era, and a personality. Exactly three Spirits exist.
- **Spirit_Catalog**: The module that defines the three Spirits.
- **SpiritProvider**: A TypeScript interface with a reply method that accepts a Spirit, a question, and Session context, and returns an asynchronous stream of text chunks, and a closing method that accepts a Spirit and Session context and returns an asynchronous stream of text chunks of the Final_Message.
- **ScriptedSpiritProvider**: The default SpiritProvider implementation. It selects replies from authored, per-Spirit scripts and performs no network calls.
- **Spirit_Engine**: The pure logic that selects a reply for a Spirit and question, and that computes Veil_Thickness.
- **Route_Handler**: The Next.js route handler that receives a question and streams the reply as a ReadableStream.
- **Session_Route_Handler**: The Next.js route handler that creates a Session for a selected Spirit, ends a closed Session for a new séance, and sets or clears the Session cookie in its response. It is the only code that sets or clears the Session cookie.
- **Closing_Session**: A Session whose Veil_Thickness has reached 0 and whose Final_Message stream has not yet ended (by completion, error, or abort). A Closing_Session accepts no further questions.
- **Closed_Session**: A Session whose Veil_Thickness has reached 0 and whose Final_Message stream has ended. A Closed_Session accepts no further questions.
- **Final_Message**: The authored closing text of a Spirit, stored in the Spirit_Catalog separately from the reply templates. The SpiritProvider streams it, the Stream_Chunker chunks it, and the Board displays it when a Session closes. It is not an Exchange.
- **Stream_Frame**: One unit of the Route_Handler response body, carrying one chunk and a segment label, which is either `reply` or `final`.
- **New_Seance_Button**: The control labelled "Begin a new séance" that is displayed when the Session is a Closing_Session or a Closed_Session and the Final_Message is fully displayed.
- **In_Progress_Exchange**: The question and the partially streamed reply of the current request, together with the Spirit name, that has not yet been recorded as an Exchange.
- **Stream_Chunker**: The pure function that splits reply text into an ordered sequence of chunks.
- **Session**: The in-memory record of one visitor's Séance, identified by a Session_Id.
- **Session_Id**: An opaque, unguessable identifier that associates browser requests with one Session.
- **Session_Store**: The server-memory module that holds Sessions. It does not persist data to disk or to a database.
- **Exchange**: One question together with the Spirit's complete reply, the Spirit that gave it, and a timestamp.
- **Spirit_Log**: The Server Component that lists the Exchanges of the current Session.
- **Apparition_Fallback**: The loading UI shown while the Spirit_Log is suspended.
- **Veil_Thickness**: An integer from 0 to 100 inclusive. 100 is a fully opaque veil and 0 is a fully thin veil.
- **Veil_Meter**: The UI element that displays the current Veil_Thickness.
- **Reduced_Motion_Preference**: The user's `prefers-reduced-motion: reduce` setting.
- **Test_Suite**: The Vitest tests, including fast-check property-based tests, run with a single command.

## Requirements

### Requirement 1: Test tooling

**User Story:** As a developer, I want the test tooling installed and working before feature work begins, so that every later requirement is verified by tests.

#### Acceptance Criteria

1. THE Seance_App SHALL declare Vitest and fast-check as development dependencies in package.json.
2. THE Seance_App SHALL provide an npm script named `test` that runs the Test_Suite once and exits without watch mode.
3. THE Seance_App SHALL resolve the `@/` import alias inside the Test_Suite in the same way as in application code.
4. WHEN the `test` script runs on a repository with a single trivial test, THE Test_Suite SHALL exit with status 0.
5. THE Test_Suite SHALL run each fast-check property with at least 100 generated cases.

### Requirement 2: Veil screen and Spirit selection

**User Story:** As a visitor, I want to choose one of three spirits on a landing screen, so that I know whom I am contacting.

#### Acceptance Criteria

1. THE Spirit_Catalog SHALL define exactly three Spirits, each with a unique identifier, a non-empty name, a non-empty era, and a non-empty personality description.
2. WHEN the Veil_Screen loads, THE Veil_Screen SHALL display the name, era, and personality description of each of the three Spirits.
3. WHEN the visitor selects a Spirit, THE Veil_Screen SHALL request Session creation from the Session_Route_Handler, which SHALL create a Session bound to that Spirit with a fresh Session_Id, an empty list of Exchanges, a Veil_Thickness of 100, and open status, and set the Session cookie, and THE Seance_App SHALL then navigate to the Seance_Screen.
4. WHEN the visitor requests the Seance_Screen without a valid Session, THE Seance_App SHALL redirect the visitor to the Veil_Screen.
5. THE Veil_Screen SHALL allow each Spirit to be selected with a keyboard alone.
6. IF Session creation fails, THEN THE Veil_Screen SHALL display an error message and keep all three Spirits selectable.

### Requirement 3: Asking a question

**User Story:** As a visitor, I want to type a question on the board, so that the spirit can answer me.

#### Acceptance Criteria

1. THE Seance_Screen SHALL display the Board, a text input for the question, and a submit control.
2. WHEN the visitor submits a question of 1 to 280 characters after trimming whitespace, THE Seance_Screen SHALL send the trimmed question to the Route_Handler.
3. IF the visitor submits a question that is empty after trimming whitespace, THEN THE Seance_Screen SHALL keep the input unchanged and display a validation message.
4. IF the visitor submits a question longer than 280 characters after trimming whitespace, THEN THE Route_Handler SHALL respond with HTTP status 400 and a JSON error body.
5. WHILE a reply is streaming, THE Seance_Screen SHALL disable the submit control.
6. WHEN the reply completes, THE Seance_Screen SHALL re-enable the submit control and clear the input.

### Requirement 4: Streaming replies

**User Story:** As a visitor, I want the spirit's reply to appear character by character, so that the séance feels alive.

#### Acceptance Criteria

1. WHEN the Route_Handler receives a valid question for a valid Session, THE Route_Handler SHALL respond with HTTP status 200 and a body that is a ReadableStream of UTF-8 text.
2. THE Route_Handler SHALL obtain the reply text from the SpiritProvider configured for the Seance_App.
3. THE Stream_Chunker SHALL split any reply text into chunks such that concatenating the chunks in order yields the original reply text exactly.
4. THE Stream_Chunker SHALL produce chunks that each contain exactly one Unicode code point, so that no surrogate pair is split, for reply text and for Final_Message text alike.
5. WHEN a chunk arrives in the browser, THE Board SHALL append the chunk to the displayed reply without reordering or dropping chunks.
6. WHEN the stream ends, THE Route_Handler SHALL close the ReadableStream and THE Session_Store SHALL record one Exchange containing the full reply.
7. IF the SpiritProvider fails before the stream ends, THEN THE Route_Handler SHALL terminate the stream with an error and THE Session_Store SHALL NOT record an Exchange for that question.
8. IF the browser aborts the request before the stream ends, THEN THE Route_Handler SHALL cancel the SpiritProvider stream and THE Session_Store SHALL NOT record an Exchange for that question.
9. IF the Seance_Screen loses the stream because of an error, THEN THE Board SHALL display an in-character error message and THE Seance_Screen SHALL re-enable the submit control.
10. WHEN the reply segment completes, THE Seance_Screen SHALL have displayed the same text that the Session_Store recorded for the Exchange.
11. THE Route_Handler SHALL encode each chunk as one Stream_Frame labelled `reply` or `final`, and THE Board SHALL decode the Stream_Frames and append each chunk to the text of its segment.
12. FOR ALL chunk sequences of both segments, encoding the sequence as Stream_Frames and then decoding the Stream_Frames SHALL yield the original ordered chunks of each segment (round-trip property).
13. THE Route_Handler SHALL emit all `reply` frames of a response before any `final` frame of that response.

### Requirement 5: Spirit provider abstraction

**User Story:** As a developer, I want a clean provider interface with a deterministic default, so that tests are repeatable and a real LLM can be added later.

#### Acceptance Criteria

1. THE SpiritProvider interface SHALL provide a reply method that accepts a Spirit, a question string, and Session context, and a closing method that accepts a Spirit and Session context, and each method SHALL return an AsyncIterable of text chunks.
2. THE Seance_App SHALL use ScriptedSpiritProvider as the default SpiritProvider.
3. THE ScriptedSpiritProvider SHALL perform no network requests.
4. FOR ALL Spirits, questions, and Session contexts, calling the ScriptedSpiritProvider reply method twice with identical inputs SHALL produce identical reply text, and calling the closing method twice with identical inputs SHALL produce identical text (determinism property).
5. FOR ALL Spirits and questions, THE ScriptedSpiritProvider SHALL return a non-empty reply.
6. FOR ALL Spirits and questions, THE ScriptedSpiritProvider SHALL return a reply drawn from the script of the chosen Spirit.
7. WHERE a different SpiritProvider implementation is configured, THE Route_Handler SHALL stream its reply and its closing text without changes to the Route_Handler, the Board, or the Spirit_Log.
9. FOR ALL Spirits, THE ScriptedSpiritProvider closing method SHALL stream text equal to the Final_Message of that Spirit in the Spirit_Catalog.
8. THE Seance_App SHALL NOT include an LLM client library or LLM credentials.

### Requirement 6: Spirit personalities

**User Story:** As a visitor, I want each spirit to speak in a distinct voice, so that my choice matters.

#### Acceptance Criteria

1. THE Spirit_Catalog SHALL provide each Spirit with a script that contains at least 8 distinct reply templates.
2. THE Spirit_Engine SHALL select replies only from the script of the Spirit bound to the Session.
3. WHEN two different Spirits receive the same question and Session context, THE Spirit_Engine SHALL select replies from disjoint scripts, so that no reply template appears in more than one Spirit's script.
4. WHERE a question contains a keyword category defined in the script (for example love, death, or future), THE Spirit_Engine SHALL select a reply template tagged for that category.
5. IF a question matches no keyword category, THEN THE Spirit_Engine SHALL select a generic reply template of the bound Spirit.

### Requirement 7: Session state in memory

**User Story:** As a visitor, I want the séance to remember what was asked during my visit, so that the log and the veil reflect my session.

#### Acceptance Criteria

1. THE Session_Store SHALL hold Sessions in server memory only and SHALL NOT write Session data to a database or to the file system.
2. WHEN a Session is created, THE Session_Store SHALL generate a Session_Id and THE Session_Route_Handler SHALL send the Session_Id to the browser in a Set-Cookie response header as an HttpOnly cookie with the SameSite=Lax attribute.
3. WHEN a request carries an unknown Session_Id, THE Seance_App SHALL treat the request as having no valid Session.
4. THE Session_Store SHALL return the Exchanges of a Session in the order in which they were recorded.
5. FOR ALL Sessions, recording N Exchanges SHALL result in exactly N Exchanges being returned, and each returned Exchange SHALL equal the recorded Exchange (round-trip property).
6. THE Session_Store SHALL keep Exchanges of different Sessions isolated from one another.
7. WHEN a Session has been idle for 60 minutes, THE Session_Store SHALL remove the Session.
8. THE Session_Store SHALL hold at most 50 Exchanges per Session and WHEN a 51st Exchange is recorded, THE Session_Store SHALL discard the oldest Exchange.
9. WHEN the server process restarts, THE Seance_App SHALL treat all previously issued Session_Ids as unknown.
10. THE Seance_App SHALL set and clear the Session cookie only in Route_Handlers, and Server Components SHALL only read the Session cookie.
11. THE Seance_App SHALL assume deployment on a single long-lived server host that serves all requests of a Session from the same process memory.
12. THE Session_Store SHALL count every recorded Exchange of a Session, including Exchanges discarded by the 50-Exchange cap, so that the count never decreases during the life of the Session.

### Requirement 8: Spirit log

**User Story:** As a visitor, I want to see my past exchanges, so that I can reread what the spirit said.

#### Acceptance Criteria

1. THE Spirit_Log SHALL be a React Server Component that reads the Exchanges of the current Session from the Session_Store.
2. THE Seance_Screen SHALL render the Spirit_Log inside its own Suspense boundary.
3. WHILE the Spirit_Log is suspended, THE Seance_Screen SHALL display the Apparition_Fallback.
4. THE Apparition_Fallback SHALL present a ghostly placeholder and SHALL expose an accessible text label that states the log is materialising.
5. WHEN an Exchange is recorded, THE Seance_Screen SHALL refresh the Spirit_Log so that the new Exchange is displayed.
6. THE Spirit_Log SHALL display each Exchange with its question, the reply, and the name of the Spirit that replied.
7. THE Spirit_Log SHALL display recorded Exchanges from newest to oldest.
8. WHILE the Session has no Exchanges and no In_Progress_Exchange exists, THE Spirit_Log SHALL display an in-character empty-state message.
9. WHEN the Route_Handler begins streaming a reply, THE Seance_Screen SHALL display the In_Progress_Exchange (question, partial reply, and Spirit name) at the top of the Spirit_Log, above all recorded Exchanges.
10. WHEN a chunk arrives in the browser, THE Seance_Screen SHALL update the reply text of the In_Progress_Exchange in the Spirit_Log with that chunk.
11. WHEN the reply segment completes and the Exchange is recorded, THE Seance_Screen SHALL replace the In_Progress_Exchange with the recorded Exchange at the top of the Spirit_Log, so that the Exchange appears exactly once.
12. IF the stream ends with an error or is aborted before the reply segment completes, THEN THE Seance_Screen SHALL remove the In_Progress_Exchange from the Spirit_Log.
13. THE Spirit_Log SHALL NOT display the Final_Message as an Exchange, and no In_Progress_Exchange SHALL exist while the `final` segment streams.
14. IF the stream ends with an error or is aborted during the `final` segment, THEN THE Spirit_Log SHALL continue to display the recorded Exchange of the completed reply segment exactly once.

### Requirement 9: Veil thickness meter

**User Story:** As a visitor, I want a meter showing the veil between worlds, so that I feel the séance deepening.

#### Acceptance Criteria

1. THE Spirit_Engine SHALL compute Veil_Thickness as an integer between 0 and 100 inclusive for every Session.
2. WHEN a Session is created, THE Spirit_Engine SHALL set Veil_Thickness to 100.
3. WHEN an Exchange is recorded in a Session, THE Spirit_Engine SHALL compute a Veil_Thickness for that Session that is less than or equal to the previous Veil_Thickness of the same Session (monotonic non-increasing property), including when the 50-Exchange cap discards the oldest Exchange.
4. WHILE the Veil_Thickness is greater than 0 and fewer than 10 Exchanges have been recorded, THE Spirit_Engine SHALL compute a Veil_Thickness that is strictly lower than before after each recorded Exchange.
5. THE Spirit_Engine SHALL compute Veil_Thickness as a pure function of the number of Exchanges recorded in the Session (as counted by the Session_Store), so that identical counts yield identical Veil_Thickness (determinism property).
6. WHEN the 10th Exchange of a Session is recorded, THE Spirit_Engine SHALL compute a Veil_Thickness of 0.
6. THE Veil_Meter SHALL display the current Veil_Thickness as a numeric value and as a visual bar.
7. THE Veil_Meter SHALL expose its value to assistive technology through the `meter` role with minimum 0, maximum 100, and the current value.
8. WHEN an Exchange is recorded, THE Seance_Screen SHALL update the Veil_Meter to the new Veil_Thickness.
10. THE Spirit_Engine SHALL compute Veil_Thickness from the Exchange count only, so that streaming, completing, aborting, or failing the Final_Message leaves the Veil_Thickness at 0.
9. WHILE the Veil_Thickness is at or below 30, THE Seance_App SHALL apply a distinct "thin veil" visual state to the Seance_Screen.

### Requirement 10: Motion and accessibility

**User Story:** As a visitor sensitive to motion, I want animations to respect my settings, so that the app remains comfortable to use.

#### Acceptance Criteria

1. WHILE the Reduced_Motion_Preference is set, THE Seance_App SHALL disable decorative animations, including flicker, drifting, and pulsing effects.
2. WHILE the Reduced_Motion_Preference is set, THE Board SHALL display each arriving chunk of the `reply` segment and of the `final` segment without a character-by-character animation delay beyond the network arrival of the chunk, and THE Veil_Meter SHALL change value without a transition.
3. WHILE the Reduced_Motion_Preference is not set, THE Board SHALL animate the planchette towards the characters of the reply and of the Final_Message.
4. THE Board SHALL expose the streaming reply and the streaming Final_Message in an `aria-live="polite"` region.
5. THE Seance_App SHALL provide text with a contrast ratio of at least 4.5:1 against its background on the Veil_Screen and the Seance_Screen in the dark theme and in the light theme.
6. THE Seance_App SHALL allow every interactive control to be reached and operated with a keyboard alone, with a visible focus indicator.

### Requirement 11: Server and project conventions

**User Story:** As a maintainer, I want the feature to follow the repository conventions, so that it stays consistent and maintainable.

#### Acceptance Criteria

1. THE Seance_App SHALL implement components as Server Components unless state, effects, or browser APIs require a Client Component.
2. THE Seance_App SHALL place app-specific components in `components/`, shared logic in `lib/`, and routes under `app/`.
3. THE Seance_App SHALL apply the Prettier configuration of the repository to all new TypeScript files.
4. WHEN `npm run typecheck` and `npm run lint` run after the feature is complete, THE Seance_App SHALL pass both without errors.
5. THE Seance_App SHALL use Next.js 16 APIs as documented in `node_modules/next/dist/docs/`.

### Requirement 12: Test coverage

**User Story:** As a maintainer, I want property-based and example-based tests, so that regressions in the engine and the stream are caught.

#### Acceptance Criteria

1. THE Test_Suite SHALL include fast-check property tests for the Spirit_Engine covering reply selection, determinism, script membership, and Veil_Thickness bounds and monotonicity.
2. THE Test_Suite SHALL include fast-check property tests for the Stream_Chunker covering the concatenation round trip and the one-code-point-per-chunk invariant for arbitrary Unicode strings and for each Final_Message in the Spirit_Catalog.
3. THE Test_Suite SHALL include fast-check property tests for the Session_Store covering the record and read round trip, ordering, per-Session isolation, and the 50-Exchange cap.
4. THE Test_Suite SHALL include Vitest tests for the Route_Handler covering status 200 streaming, status 400 on invalid input, rejection of an unknown Session_Id, and cancellation on abort. The tests SHALL also cover Stream_Frame encoding and decoding, including the round-trip property for arbitrary chunk sequences of both segments.
5. THE Test_Suite SHALL include Vitest component tests for the Veil_Screen, the Board, the Veil_Meter, the Spirit_Log, and the Apparition_Fallback.
6. THE Test_Suite SHALL include a test that verifies decorative animations are disabled under the Reduced_Motion_Preference.
7. THE Test_Suite SHALL include a fast-check property test that, for arbitrary sequences of recorded Exchanges including sequences longer than 50, verifies that Veil_Thickness stays within 0 to 100, never increases within a Session, and is 0 from the 10th recorded Exchange onward.
8. THE Test_Suite SHALL include a fast-check property test that verifies the Session_Store counts every recorded Exchange independently of the 50-Exchange cap.
9. THE Test_Suite SHALL include Vitest tests for the Session_Route_Handler verifying that the Session cookie is sent in the Set-Cookie header with the HttpOnly and SameSite=Lax attributes for Session creation, and that the cookie is cleared in the response for a new séance request.
10. THE Test_Suite SHALL include a test that verifies Server Component modules do not set or delete cookies.
11. THE Test_Suite SHALL include Vitest tests for the Route_Handler verifying that the Exchange which brings Veil_Thickness to 0 is followed in the same stream by `final` frames and then closes the Session, and that a question for a Closing_Session or a Closed_Session is rejected with HTTP status 409, is not passed to the SpiritProvider, and records no Exchange.
12. THE Test_Suite SHALL include Vitest tests verifying that a new séance request removes the closed Session, clears the cookie, and makes the closed Session_Id unknown, and that the subsequent Spirit selection on the Veil_Screen creates a Session with a Session_Id different from the closed Session_Id, an empty Spirit_Log, a Veil_Thickness of 100, and the newly chosen Spirit, including a Spirit different from the one of the closed Session.
13. THE Test_Suite SHALL include Vitest component tests verifying that the Board displays the Final_Message character by character from `final` frames, that, for a Closing_Session and a Closed_Session, the question input and submit control are disabled, that the New_Seance_Button is displayed once the Final_Message is fully displayed, and that activating the New_Seance_Button navigates to the Veil_Screen.
14. THE Test_Suite SHALL include Vitest component tests verifying that the In_Progress_Exchange appears above all recorded Exchanges in the Spirit_Log, updates with each chunk, is replaced by the recorded Exchange exactly once on completion, and is removed on error or abort.
15. THE Test_Suite SHALL include a fast-check property test verifying that, for each Spirit, streaming the Final_Message through the SpiritProvider closing method, the Stream_Chunker, Stream_Frame encoding, and Stream_Frame decoding yields text equal to the Final_Message exactly.
16. THE Test_Suite SHALL include Vitest tests for the Route_Handler verifying that the Final_Message segment does not add an Exchange, does not change the Exchange count or the Veil_Thickness, and that an error or abort during the `final` segment leaves the recorded Exchange in place and the Session a Closed_Session.
17. THE Test_Suite SHALL include a Vitest test verifying that a reload of the Seance_Screen for a Closing_Session or a Closed_Session displays the full Final_Message without streaming, the recorded Exchanges, a Veil_Thickness of 0, and the New_Seance_Button.

### Requirement 13: End of the séance

**User Story:** As a visitor, I want the séance to close with a farewell from the spirit once the veil is gone, and to be able to begin again, so that the experience has a clear ending and can be replayed.

#### Acceptance Criteria

1. WHEN the recording of an Exchange brings the Veil_Thickness of a Session to 0, THE Session_Store SHALL mark the Session as a Closing_Session.
2. THE Spirit_Catalog SHALL provide each Spirit with exactly one non-empty Final_Message that does not appear in the script of any Spirit.
3. WHEN the Route_Handler records the Exchange that brings the Veil_Thickness to 0, THE Route_Handler SHALL continue the same response stream, after the last `reply` frame and without a second request, by obtaining the Final_Message of the Spirit bound to the Session from the SpiritProvider closing method, splitting it with the Stream_Chunker, and emitting it as `final` frames.
4. WHILE the Veil_Thickness is greater than 0, THE Route_Handler SHALL emit no `final` frame.
5. WHEN a `final` frame arrives in the browser, THE Board SHALL append its chunk to the displayed Final_Message in order, using the same chunk handling and Reduced_Motion_Preference rules as for the reply.
6. WHEN the `final` segment ends, THE Route_Handler SHALL close the ReadableStream and THE Session_Store SHALL mark the Closing_Session as a Closed_Session.
7. IF the SpiritProvider fails during the `final` segment, or the browser aborts the request during the `final` segment, THEN THE Route_Handler SHALL stop the `final` segment, THE Session_Store SHALL keep the Exchange already recorded, and THE Session_Store SHALL mark the Closing_Session as a Closed_Session.
8. THE Session_Store SHALL NOT record the Final_Message as an Exchange, and the Final_Message SHALL NOT count toward the 50-Exchange cap or toward the Exchange count used for Veil_Thickness.
9. WHILE the Session is a Closing_Session or a Closed_Session, THE Seance_Screen SHALL disable the question input and the submit control.
10. WHEN the Final_Message is fully displayed on the Board, THE Seance_Screen SHALL display the New_Seance_Button.
11. WHEN the visitor requests the Seance_Screen for a Closing_Session or a Closed_Session, THE Seance_Screen SHALL display the complete Final_Message without streaming it again, the recorded Exchanges, a Veil_Thickness of 0, and the New_Seance_Button.
12. IF the Route_Handler receives a question for a Closing_Session or a Closed_Session, THEN THE Route_Handler SHALL respond with HTTP status 409 and a JSON error body, SHALL NOT call the SpiritProvider, and THE Session_Store SHALL NOT record an Exchange.
13. IF a Session becomes a Closing_Session while another reply for the same Session is still streaming, THEN THE Session_Store SHALL NOT record an Exchange for that other reply.
14. WHILE the Session is a Closing_Session or a Closed_Session, THE Veil_Thickness SHALL remain 0 and the Session SHALL remain a Closing_Session or a Closed_Session until the Session is removed.
15. WHEN the visitor activates the New_Seance_Button, THE Seance_Screen SHALL send a new séance request to the Session_Route_Handler.
16. WHEN the Session_Route_Handler receives a new séance request for a Closing_Session or a Closed_Session, THE Session_Route_Handler SHALL remove that Session from the Session_Store, clear the Session cookie in its response, and respond with HTTP status 200, without creating a new Session and without binding any Spirit.
17. WHEN the new séance request succeeds, THE Seance_App SHALL navigate to the Veil_Screen, where the visitor chooses a Spirit as in Requirement 2, so that the Spirit of the closed Session is not carried over.
18. WHEN the visitor selects a Spirit on the Veil_Screen after a new séance, THE Session_Route_Handler SHALL create the Session as specified in Requirement 2 criterion 3, with a Session_Id different from the removed Session_Id, and set the Session cookie.
19. WHEN the Session_Route_Handler creates a Session while the request carries the Session cookie of an existing Session, THE Session_Route_Handler SHALL remove that existing Session from the Session_Store.
20. IF the new séance request fails, THEN THE Seance_Screen SHALL display an error message, keep the New_Seance_Button enabled, and keep the closed state unchanged.
21. IF the Session_Route_Handler receives a new séance request for an unknown Session_Id, THEN THE Session_Route_Handler SHALL respond with HTTP status 401 and a JSON error body and SHALL NOT remove or create any Session.
22. IF the Session_Route_Handler receives a new séance request for a Session that is not a Closing_Session or a Closed_Session, THEN THE Session_Route_Handler SHALL respond with HTTP status 409 and a JSON error body and SHALL NOT remove or create any Session.
