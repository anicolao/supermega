# Player summaries, bonus feedback and final comparisons

The player tab now includes the current score-sheet total, stars earned in this round, and accumulated moons. These use the existing scoring/reward model; final unfinished-card and moon adjustments remain end-of-game scoring. Tabs stay visible on phones and use two rows for crowded small-screen tables. The large tabletop view includes each seat's score alongside its resource totals.

Pending rewards use the shared reward artwork beside the contextual Ready/Undo group. Their label distinguishes pending choices from rewards currently collecting, making the disabled Ready state understandable. Direct target taps still choose a matching bonus automatically. The strip clears when bonuses settle; Undo restores the previous mark/reward state. Cards reserve space for the strip when fitting a direct-marking tray.

Newly earned lines trigger an illustrated BONUS burst, enlarged reward, generated-star confetti and a soft ascending six-note chime. This runs beside immediate choice feedback and the existing sequential collection flights. It adds no extra choice, confirmation or delay before marking. Undo, rollback and inspector close cancel the effects. Reduced motion omits the burst; the existing sound preference controls the chime. Reconnecting/replaying an existing game does not celebrate historical bonuses.

Finished games show complete score sheets directly on the table, ordered by score and moon tiebreak. A measured grid compares all sheets together when they fit. Limited screens page groups of complete sheets, rather than fragments of a single sheet. The Scores menu uses the same comparison grid and adapts while resizing.

## Validation

- Type check, all 45 unit tests and production build passed. Layout unit tests cover complete three-/six-player comparisons and constrained-view grouping.
- Ad hoc native-touch WebKit review used the production app and isolated Auth/Firestore emulators. It replayed legal three-/six-player games to generate representative states; production histories were not changed.
- All three final sheets fit at 1180×820, 1024×768 and 768×1024; all six fit at 1920×1080, including the Scores dialog. Phone/short-landscape grouping was reviewed at 390×844, 320×568, 844×390 and 568×320.
- Three- and six-player tabs/trays remained within the viewport, without document scrolling. Nonzero tab scores, current-round stars and moon totals matched replayed state. Crowded landscape tabs use two rows, and the logo stays clear of the round/draw heading.
- Actual taps earned a numeric bonus, displayed the pending strip and disabled Ready, consumed matching bonuses directly to enable Ready, and exercised Undo and reduced motion. A separate automatic-award case exercised the celebration and collection together, with effects settling without extra clicks.

These are review captures and ad hoc observations, not screenshot baselines or a new gameplay e2e suite. The previously deferred e2e gap remains deferred.

![Phone player summaries](player-feedback/player-tabs-phone.png)

![Six-player landscape summaries](player-feedback/player-tabs-landscape.png)

![Pending bonus beside Ready](player-feedback/pending-bonuses.png)

![Earned bonus celebration](player-feedback/bonus-fanfare.png)

![Three final sheets together](player-feedback/final-three.png)

![Six final sheets together](player-feedback/final-six.png)
