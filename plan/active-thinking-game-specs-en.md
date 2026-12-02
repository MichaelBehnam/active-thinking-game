# Active Thinking Game Specifications

*Working document for building the games with AI. Based on a review of activethinking.co.il.*

## How to use this document

This is a specification I wrote. It is not a copy of the site’s code or its exact rules. The site documents only a few games explicitly (N-Back, Stroop, Trail Making, name-and-face pairs and a few more). For the rest, I inferred the mechanics from the game name, its skill tags and the classic tasks in the research literature. Each spec is therefore a reasonable starting point that you can change. Games where the inference is weaker are marked (assumption).

To build a game: give the AI the shared framework below plus the spec of one game, and add the request template at the end of this document.

## Shared framework for all games

**Suggested stack:** a single HTML page or a React component, no server dependency, Hebrew with RTL support.

**Uniform game interface** (so every game plugs into the same training session):

```
interface Game {
  id: string;
  skills: ('memory'|'attention'|'speed'|'flexibility'|'problemSolving')[];
  init(level: number): void;      // build a round for the given level
  start(): void;
  onInput(event): void;
  getResult(): { accuracy: number; avgReactionMs: number; score: number; levelDelta: -1|0|1 };
}
```

**Session structure:** short instruction screen with an example, then 3 to 5 rounds or 60 to 90 seconds, then a results screen, then the next game in the workout.

**Difficulty adaptation:** levels 1 to 10. Accuracy above 80% in a session raises the level, accuracy below 60% lowers it, and anything in between keeps it. Each game defines which parameters change per level.

**Scoring:** base points for every correct answer, a small speed bonus, and a light penalty for mistakes. No harsh penalty, since the target audience is older adults.

**Accessibility for older users:** large buttons (at least 56px), font size above 20px, high contrast, no reliance on color alone, no pressure timer by default (a relaxed mode with no time limit), simple-language instructions, and an option to pause at any time.

**Data to save per session:** date, game id, level, accuracy, average reaction time, score.

## Skill: Memory (16 games)

### 1. Memory Game (משחק זיכרון)

**Goal:** Find matching pairs. **Flow:** A board of face-down cards. Each turn flips two cards. A matching pair stays face up. A mismatch flips back after about one second. **Difficulty:** Board size from 2×2 up to 6×6, and later images that look similar to each other. **Scoring:** Number of attempts compared with the minimum possible, plus time.

### 2. Quantitative Memory (זיכרון כמותי) (assumption)

**Goal:** Remember quantities. **Flow:** Several groups of items (for example apples and pears) appear in different positions for a few seconds. Then a question is asked: how many apples were there, which group was larger, or what was the total. The answer is chosen from four options. **Difficulty:** More groups, larger quantities, shorter exposure time. **Scoring:** Accuracy and speed.

### 3. Serial Memory (זיכרון סדרתי)

**Goal:** Reproduce a sequence. **Flow:** Simon-style. Tiles light up in a certain order and the user taps them in the same order. Each success lengthens the sequence by one. **Difficulty:** Starting length of 3, display speed, and number of tiles (4 to 9). **End:** Two mistakes in a row. **Scoring:** Longest sequence reproduced.

### 4. Backward Memory Challenge / N-Back (אתגר זיכרון לאחור)

**Goal:** Detect that an item is identical to the one shown n steps back. **Flow:** A stream of stimuli (letters, shapes or positions). Each is shown for half a second, followed by a pause of about two seconds. The user presses “Match” when the current stimulus equals the one from n steps earlier. About 30% of stimuli are targets. **Difficulty:** n from 1 to 4, type of stimulus, presentation pace. **Scoring:** Hits minus false alarms. **Note:** Documented on the site as a real N-Back.

### 5. Verbal-Numeric Memory (זיכרון מילולי-מספרי)

**Goal:** Remember words and numbers together. **Flow:** A mixed sequence such as “table 7 sea 3” is shown. After it disappears, the user reproduces it in the correct order, either by choosing items or by typing. **Difficulty:** Sequence length (3 to 8), exposure time, and recall in reverse order at higher levels. **Scoring:** Items in the right position.

### 6. Sequence Forge (חישול רצפים) (assumption)

**Goal:** Reproduce a sequence that keeps growing. **Flow:** A sequence of items is shown. Each round adds one new item at the end, and the user reproduces the whole sequence from the beginning. At high levels, distractor items that are not part of the sequence also appear. **Difficulty:** Sequence length and number of distractors. **Scoring:** Maximum length reached.

### 7. Shape Sequencer (רצף צורות) (assumption)

**Goal:** Remember a sequence of colored shapes. **Flow:** Colored shapes appear one after another, then the user reproduces them from a palette. Attention component: only shapes of a certain color (for example red) count, and the others are ignored. **Difficulty:** Length, number of colors and shapes, pace. **Scoring:** Accuracy.

### 8. Emoji Factory (מפעל האימוג׳י) (assumption)

**Goal:** Combine memory, filtering and speed. **Flow:** Emoji move along a conveyor belt. A rule is displayed, such as “tap every animal”. The user taps matching items. At the end of the round a memory question appears: which emoji appeared? **Difficulty:** Belt speed, rule complexity, number of distractors. **Scoring:** Hits, false taps and the memory question.

### 9. Quantum Memory Maze (מבוך קוונטי) (assumption)

**Goal:** Navigate a maze whose correct path disappears. **Flow:** A grid of cells where the correct path is shown for a few seconds and then hidden. The user moves from the entrance to the exit by tapping adjacent cells. A wrong step returns the user to the last checkpoint and costs a life. **Difficulty:** Grid size (4×4 up to 8×8), path length, exposure time. **Scoring:** Number of wrong steps and time.

### 10. Synapse Sprinter (מרוץ סינפסות) (assumption)

**Goal:** Fast reproduction of a sequence. **Flow:** Nodes in a network light up in a quick sequence and the user reproduces it against a clock. Each correct reproduction lengthens the sequence and shortens the time allowed. **Difficulty:** Length, pace and time allowed. **Scoring:** Maximum length plus a time bonus.

### 11. Mind Weaver (אורג המחשבות) (assumption)

**Goal:** Memory and flexibility. **Flow:** Items with two attributes (for example color and shape) are shown. Before each round a rule is set: remember by color, or remember by shape. After the items are hidden, a question is asked according to the current rule. The rule changes between rounds. **Difficulty:** Number of items and frequency of rule changes. **Scoring:** Accuracy, with a separate measure for the first round after each rule change.

### 12. Fast Food Memory / Active Bistro (זיכרון מזון מהיר) (assumption)

**Goal:** Working memory. **Flow:** A customer asks for several items (burger, fries, drink) and the order is shown for a few seconds. The user then assembles it from a menu. Later, several customers arrive in a row. **Difficulty:** Items per order, number of customers, display time. **Scoring:** Correct items, with a bonus for a perfect order.

### 13. Constellation / The Observatory (מפת הכוכבים) (assumption)

**Goal:** Visual-spatial memory. **Flow:** A night sky with stars. Some of them light up in a certain order and the user taps the same stars in the same order. A variant without order asks only for the positions. **Difficulty:** Total number of stars, number of lit stars, exposure time. **Scoring:** Correct stars, with a bonus for correct order.

### 14. Name Café (קפה נעים מאוד)

**Goal:** Remember names that go with faces. **Flow:** Customers enter a café, each with a face and a name shown for a few seconds. After several more customers have come and gone, a returning customer appears and the user picks the correct name from 3 or 4 options. A question about the customer’s order can be added. **Difficulty:** Number of customers, similarity between names, display time. **Scoring:** Correct matches. **Note:** Documented on the site as name-and-face pairs.

### 15. City Drive (נסיעה בעיר) (assumption)

**Goal:** Remember a route. **Flow:** A map with a route and instructions is displayed (turn right at the school, straight to the bridge). Then the user “drives” and at every intersection chooses a direction from memory. **Difficulty:** Route length, number of intersections, similar-looking landmarks. **Scoring:** Correct intersections.

### 16. Code Breach (פריצת הקוד) (assumption)

**Goal:** Crack a secret code. **Flow:** Mastermind style. A hidden code of 3 to 5 symbols. The user guesses and gets feedback (how many are in the right place and how many are the right symbol in the wrong place). The feedback from earlier guesses fades after a few seconds, so the user has to remember it. **Difficulty:** Code length, number of symbols, how long the feedback stays visible. **Scoring:** Number of guesses.

## Skill: Attention (6 games)

### 17. Stroop Test (מבחן סטרופ)

**Goal:** Suppress the automatic reading response and name the ink color. **Flow:** A color word (“red”, “blue”) appears in an ink color that may or may not match. The user presses the button for the ink color, not the word. About 50% of the trials are incongruent. **Difficulty:** More colors (3 to 6), a shorter time limit, and a rule change mid-game (sometimes answer by the word). **Scoring:** Accuracy and reaction time, with the time gap between congruent and incongruent trials measured separately. **Note:** Documented on the site as the original task.

### 18. Object Identification (זיהוי אובייקטים)

**Goal:** Find a target among distractors. **Flow:** A target item is shown, then a screen crowded with dozens of similar items. The user taps the target as fast as possible. **Difficulty:** Number of distractors, similarity between target and distractors, item size. **Scoring:** Search time and accuracy. **Note:** Documented on the site as a search task.

### 19. Radar Scanner (סורק רדאר) (assumption)

**Goal:** Attention and memory. **Flow:** A radar screen with a sweeping beam. Dots appear briefly and the user taps the remembered dot positions, or taps only when the beam passes over a new dot. **Difficulty:** Number of dots, beam speed, decoy dots. **Scoring:** Dots found without false alarms.

### 20. Target Tracker (מעקב מטרה)

**Goal:** Track a moving object among similar ones. **Flow:** Several identical objects appear and one is highlighted for a second. Then all of them move randomly. At the end the user taps the one that was highlighted. **Difficulty:** Number of objects (4 to 12), number of targets, speed, tracking duration. **Scoring:** Accuracy and speed. **Note:** Documented on the site as a tracking task.

### 21. Candy Factory (מכונת הסוכריות) (assumption)

**Goal:** Attention, flexibility and speed. **Flow:** Candies move on a conveyor belt. A rule is shown at the top, for example “take only red ones” or “take only round ones”. The user taps only matching candies. The rule changes every few candies, and the change is clearly signaled. **Difficulty:** Belt speed, frequency of rule changes, combined rules. **Scoring:** Hits minus wrong taps.

### 22. Shell Game (משחק הכוסות) (assumption)

**Goal:** Track a cup. **Flow:** A ball is placed under one cup, the cups swap places, and the user picks where the ball is. **Difficulty:** Number of cups (3 to 6), number of swaps, speed. **Scoring:** Accuracy. Additional balls can be added at higher levels.

## Skill: Processing Speed (3 games)

### 23. Quick Perception (תפיסה מהירה)

**Goal:** Fast and accurate reaction. **Flow:** A stimulus (shape, color or symbol) appears briefly and the user reacts quickly according to a simple rule, such as tapping when a certain symbol appears, or choosing a side. **Difficulty:** Shorter exposure time and more complex response rules. **Scoring:** Average reaction time and accuracy. **Note:** Documented on the site as fast, accurate reaction.

### 24. Trail Making (שביל-היצירה)

**Goal:** Connect circles in order as fast as possible. **Flow:** Numbered circles are scattered on the screen. The user taps them in order (1, 2, 3...) and a line is drawn between them. A wrong circle is flagged and not counted. The advanced version (Trail B) alternates numbers and letters: 1, A, 2, B. **Difficulty:** Number of circles (10 to 25), layout spread, and moving to numbers plus letters. **Scoring:** Completion time and number of errors. **Note:** Documented on the site as based on the classic test.

### 25. Sum Clash (התנגשות סכומים) (assumption)

**Goal:** Fast arithmetic. **Flow:** Numbers fall or move across the screen. A target number is shown (for example 15) and the user taps two numbers whose sum equals the target before they reach the bottom. **Difficulty:** Falling speed, size of numbers, type of operation (addition, subtraction, multiplication). **Scoring:** Correct pairs and streaks without mistakes.

## Skill: Cognitive Flexibility (2 games)

### 26. Mind Shift (הסתגלות מחשבתית)

**Goal:** Switch rules without getting stuck. **Flow:** A stimulus with two attributes is shown, for example a colored shape. A cue or heading states the rule: “by color” or “by shape”. The user picks one of two buttons according to the current rule. The rule changes every 3 to 6 stimuli. **Difficulty:** Switch frequency, number of rules, and a stage where the switch is not signaled. **Scoring:** Accuracy and reaction time, with the switch cost measured separately (the gap between the first stimulus after a switch and the rest). **Note:** Documented on the site as a rule-switching task.

### 27. Track Switcher (בקרת רכבות)

**Goal:** Manage several changing demands at once. **Flow:** A rail network with several colored trains heading toward stations. The user taps switches to route each train to the station of its color before it reaches the junction. The destination rules change during the game. **Difficulty:** Number of trains, number of junctions, speed, rule changes. **Scoring:** Trains that reached the right destination, minus collisions. **Note:** Documented on the site as managing several changing demands.

## Skill: Problem Solving (6 games plus 3 newer ones)

### 28. Pattern Recognition (משחק הדפוסים)

**Goal:** Identify a visual regularity. **Flow:** A series of shapes that follows a rule (for example growing sizes or alternating colors) with the last item missing. The user picks the missing item from 4 to 6 options. **Difficulty:** Number of rules (one to three at once) and series length. **Scoring:** Accuracy and time. **Note:** Described on the site as pattern recognition and planning.

### 29. Mind Mosaic (פסיפס מחשבתי)

**Goal:** Planning and problem solving. **Flow:** A model of a colorful mosaic is displayed. The user rebuilds it on an empty board, where some tiles require rotation or swapping. In another variant the model is shown briefly and then disappears (memory). **Difficulty:** Board size and number of colors. **Scoring:** Moves compared with the minimum, and time. **Note:** Described on the site as planning and problem solving with a memory component.

### 30. Quantum Tiles / Tile Studio (אריחי הקוונטום) (assumption)

**Goal:** Problem solving with spatial memory. **Flow:** A grid of tiles, some of which light up briefly. The user must rotate or move tiles so that the remembered pattern is completed. **Difficulty:** Grid size and number of active tiles. **Scoring:** Completed patterns and number of moves.

### 31. Shape Fit (פאזל צורות)

**Goal:** Planning and fitting shapes. **Flow:** A large empty shape and several pieces (tangram style). The user drags each piece into place so everything fits without overlap. **Difficulty:** Number of pieces and the option to rotate them. **Scoring:** Time and number of attempts. **Note:** Documented on the site as pattern recognition and planning.

### 32. Shape Cipher (צופן הצורות)

**Goal:** Complete a regularity in a table of shapes. **Flow:** A 3×3 table of shapes with one empty cell. The rule applies across rows and columns (for example every row contains each shape once, or the number of sides increases). The user chooses the missing shape from 6 options. **Difficulty:** Number of rules and how hidden they are. **Scoring:** Accuracy and time. **Note:** Documented on the site as Raven-matrices style.

### 33. Mental Rotation (סיבוב מרחבי) (assumption)

**Goal:** Mentally rotate shapes. **Flow:** One shape is shown, next to several shapes where some are the rotated version and some are mirror images. The user marks the one that is identical after rotation. **Difficulty:** Shape complexity, rotation angles, and moving from 2D to 3D. **Scoring:** Accuracy and time.

### 34. Logic Scales (מאזני חשיבה) (newer game, assumption)

**Goal:** Logic and deduction. **Flow:** Balance scales with shapes in the pans. The user compares several weighings to work out the relative weight of each shape, then completes a missing weighing. **Difficulty:** Number of shapes and relations. **Scoring:** Accuracy and time.

### 35. Shopping Trip (קניות בקניון) (newer game, assumption)

**Goal:** Planning and budgeting. **Flow:** A shopping list, a budget and a map of stores. The user selects items and a route that stays within the budget and the time limit. **Difficulty:** Number of items, constraints, changing prices. **Scoring:** Meeting the constraints and route efficiency.

### 36. Animal Jigsaw (פאזל החיות) (newer game, assumption)

**Goal:** Assemble a picture. **Flow:** A picture of an animal is cut into shuffled pieces. The user drags each piece to its place. **Difficulty:** Number of pieces (4 to 36), rotations, and a hint image that disappears. **Scoring:** Time and number of moves.

## Bonus games (17 games)

Classic enjoyment games that do not count toward training scores. The site offers one per day for free. Most are well-known games with open-source libraries available, so the specs here are short. You can ask the AI for a full implementation based on the standard rules.

### Board games against the computer

- **Checkers (דמקה):** 8×8 board, regular pieces and kings, mandatory capture under the usual rules. Computer opponent using minimax with variable depth (easy, medium, hard).
- **Chess (שחמט):** Full rules (castling, promotion, en passant). “Beginner” and “Advanced” levels set by the computer’s search depth. Recommended: use a library such as chess.js for legal moves and a simple engine for the opponent.
- **Backgammon (שש-בש):** A board of 24 points, 15 pieces per player, two dice including doubles. Computer opponent with a simple heuristic (hit, keep pieces safe).
- **Thinking City (עיר החשיבה):** A Monopoly-style board game. Roll a die, move, and buy streets. Some squares trigger a short thinking challenge (a riddle, a memory task or a calculation) to earn a benefit or to buy. (assumption)
### Card and tile games

- **Mahjong (מאהג׳ונג):** Mahjong solitaire. Remove pairs of identical free tiles (no tile on top, and the left or right side open). Include a hint and a shuffle when no moves remain.
- **Solitaire (סוליטר):** Classic Klondike with a new deal every day, using a seed derived from the date.
### Puzzles

- **Rubik’s Cube (קובייה הונגרית):** 3×3×3 cube. Rotate faces in sequence until each face is a single color. Include random scramble and restart. Recommended: three.js.
- **Sliding Puzzle (פאזל הזזה):** A board from 3×3 to 5×5 with one empty cell. Slide numbers into place. The shuffle must be solvable (check inversion parity).
- **Picture Puzzle (פאזל תמונה):** A picture split into shuffled pieces that are dragged into place. Difficulty by number of pieces.
- **Light Beam Puzzle (פאזל קרן אור):** A board with a light source, mirrors and targets. The user rotates or places mirrors so that the beam hits every target.
- **Sokoban (סוקובאן):** Push boxes onto target squares on a grid. The character only pushes, never pulls. Include undo and level reset. Levels can be generated from a text file.
- **Symbol Sudoku (סודוקו סמלים):** Sudoku with symbols instead of digits (for example 6 symbols on a 6×6 board). Generate a board with a unique solution and check conflicts in real time.
- **Classic Sudoku (סודוקו קלאסי):** Classic 9×9 Sudoku with digits 1–9, strictly unique solution generation, 10 gradual difficulty levels (Naked/Hidden Singles for beginners up to challenging boards), pencil candidate notes with auto-cleanup, smart logical hints, optional real-time conflict highlighting, undo, full keyboard and touch support for desktop and mobile, and senior-friendly large typography & high-contrast mode.
### Matching and connecting games

- **Emoji Drop (אמוג׳י דרופ):** A board of emoji. Swap two neighbors, and when a line of 4 or more identical emoji forms they disappear and the board refills. Bonus for chains.
- **Color Connect (חיבור צבעים):** A board with pairs of colored dots (Flow Free style). Connect each pair with a line that does not cross other lines, with the goal of filling the whole board.
### Word and maze games

- **Word Clear (מחיקת מילים):** A grid of letters where the user finds Hebrew words. A found word is erased and the letters above it fall. The goal is to clear the board. Requires a Hebrew dictionary.
- **Maze (מבוך):** A randomly generated maze (DFS algorithm). The user navigates from entrance to exit with keys, taps or swipes. Difficulty by maze size.
## AI request template

Copy this template and paste the relevant spec from this document in place of the placeholder:

```
Build a cognitive training game in Hebrew as a single HTML file (no server dependency).
The game: [GAME NAME]
The spec: [PASTE THE GOAL, FLOW, DIFFICULTY AND SCORING HERE]

Requirements:
1. Implement the interface with init(level), start(), onInput(), getResult() as defined in the document.
2. A short instruction screen before the game and a results screen at the end.
3. 10 difficulty levels, with automatic adaptation by accuracy (above 80 percent goes up, below 60 percent goes down).
4. RTL interface, large buttons, font above 20px, high contrast, no pressure timer by default.
5. Keep results in memory only (no localStorage).
6. Clean code with comments explaining the parameters of each level.
```

It is better to ask the AI for one game at a time and test it before moving on. Once one game works, ask the AI to extract the shared framework (instructions, levels, results) for reuse in the other games.
