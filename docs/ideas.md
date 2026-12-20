# Manywise idea inbox

These are possibilities for later. An entry here carries no priority or approval to build. Keep the original motivation with each idea so a future agent can pick it up.

## Product direction

### A lightweight foundation for teaching almost any skill

*December 12, 2026*

Manywise could give a learner’s agent the tools to teach almost anything people want to master. Keep the shared app lightweight. Bring in the tools that let the agent create a useful exercise for the skill at hand, whether that’s a playable chess position or a rhythm to practice on guitar.

**Where does practice happen?** A chess player can try a move inside Manywise. A guitarist needs a guitar and a speedcuber needs a cube. Someone learning a video game still needs to play the game. In each case, ask what the agent can help the learner try, what the learner can bring back for feedback, and what the teacher can actually tell from it.

### Dedicated ways to study

*December 12, 2026*

Manywise could eventually support a wide range of learning goals, including niche ones with their own ways of practicing and measuring progress. A subject preset could give the learner a place built around that goal and equip the teacher with tools specific to it.

**A question for every feature.** What can the learner and teacher do together here that would be difficult in a general chat? Standardized test prep is a promising place to explore that question.

## Product features

### Student AI offers in onboarding

*December 12, 2026*

A student could spend their first session hunting for a discount, sign up for a plan, then discover it won’t work with Manywise. They may never get to a lesson.

Give students one place to find current AI promotions, see which ones they qualify for, and get their own subscription directly from the provider. Make it easy to come back and start learning. Students who already have access or want to try the offline demo should be able to skip the search.

**Why it matters.** The broader bet is that a polished, easy first session helps learners come back. Can a student get from opening Manywise to a useful first lesson without having to figure out subscriptions on their own?

**Question for later.** How can we keep eligibility, expiration dates and renewal prices current, and show which plans [actually work with Manywise](adr/0002-local-provider-harnesses.md) before anyone pays?

### Standardized test prep in one place

*December 12, 2026*

A student aiming for a 1450 on the SAT might have scores in one place, missed questions in another and study advice scattered across chats. When they sit down to study, they still have to work out what to practice next.

Imagine choosing **SAT** when creating a subject, entering a target score and test date, and coming back to that same place throughout prep. The student could see how their practice scores have changed, compare section results against their goal, revisit the attempts behind a pattern and start the next recommended exercise.

ACT, LSAT and MCAT could each have their own preset, reflecting how that exam is structured and scored. For the MCAT, the founder’s **Career Pulse** project is a reference for the prep experience. Keep the focus here on preparing for the exam and leave broader medical school planning out of scope.

## Visual identity

### Drafting Room and other motion studies

*December 12, 2026*

The current design feels polished but bland. Explore a recognizable theme that carries through from the subject overview into practice. The founder is drawn to Drafting Room, especially the potential for clean blueprint animations.

The [earlier motion studies](design/theme-studies.html) compare Drafting Room, Blueprint, Harmonic, Risograph and Origami using a sample lesson. Drafting Room is the founder’s preferred direction for further exploration.

### A drafting room that grows with the learner

*December 12, 2026*

The [design brief](superpowers/specs/2026-12-12-drafting-room.md) and [implementation plan](superpowers/plans/2026-12-12-drafting-room.md) carry the chat and shared drawing into the desktop app. The broader subject and garden ideas below remain exploratory.

Imagine opening a different subject folder on the same desk. Paper edges, rulers, raised labels and a taped teacher’s note give the tools a little physical presence. The [interactive study](design/drafting-room.html) tries this with a lily, a guitar, lunar phases and a processor. The drawings are hand-authored and the teacher is simulated.

The study now opens on a shelf of four illustrated folders. Open one to compare the map and list, try a lesson, find the answer in Topics and save a flashcard in Artifacts. Computing also has a worker timeline to test how the drawing tools translate to a simulation. The welcome guide, sample histories and uploads are illustrative. Changes last only for the preview session.

In the [chat study](design/drafting-room.html#chat), the learner and teacher can point to the same drawing. Tap “stigma” in a reply to mark it on the lily, or select a part on the lily to bring it into a question. Try “What happens next?” to see the teacher draw a cutaway on the same flower. Keep the draft and the learner’s practice answer separate. A question about a part should never submit it as an answer.

**Color and motion.** Keep warm ivory graph paper, cobalt ink, a pale yellow teacher’s note and narrow colored strips along the subject tabs. Let illustrations carry the richest color. A shared set of pigments should make every drawing feel at home on the same desk.

When a new illustration first appears, draw the outlines in ink and fill each part automatically with overlapping strokes. Follow the shape of each petal or the grain of the guitar. Keep the ink visible throughout and avoid a circular reveal across the whole canvas. The effect should feel like the teacher is sketching something for this learner, right here on the page. Color appears regardless of exploration, hints or answers. Keep the drawing usable during the animation. Show the finished illustration immediately on return or with reduced motion.

The learner’s own AI could create a working illustration for the exact question they bring. For example, a guitarist could ask why two strings share a note name and get a playable drawing of those strings. The agent could specify parts, labels, relationships and allowed interactions as data. Manywise would check that description and draw it with the same ink, line weights, lettering and controls as the rest of the desk.

The garden idea is about how the workspace changes over time. A question, an unexpected answer or a new interest could lead to a new branch with a drawing and a practice task of its own. Show why the branch appeared, let the learner choose what to explore and keep earlier work in reach. The garden tracks what has grown in the subject. A new leaf says nothing about mastery.

## Artifacts and tools for agents

Ideas for things the teacher could create or use with a learner, including what the learner could do with them.

### Exam-specific practice and review

*December 12, 2026*

For the [test prep subject](#standardized-test-prep-in-one-place), the teacher could run a timed practice set and review missed questions alongside earlier attempts. For example, a student solves linear equations unaided in untimed practice but leaves them blank near the end of timed sets. The teacher could show those attempts and offer a short pacing exercise to test whether time pressure explains the difference.

Keep reported test scores distinct from results on these drills. A handful of generated questions shouldn’t turn into a predicted SAT score.

### Practice tools for hands-on skills and games

*December 12, 2026*

- **Guitar and other instruments.** The teacher could write a two-bar exercise around a tricky chord change, show the finger positions and loop a backing rhythm at a tempo the learner controls. If the learner says they lose the beat switching from G to C, the teacher could isolate that transition for the next round.
- **Speedcubing.** The teacher could set up a specific pattern on a virtual Rubik’s Cube, give the learner moves to reproduce it on their own cube and let them step through a solution from any angle. The learner could then try recognizing the same pattern in a different orientation without the animation.
- **Chess.** The learner could bring in a game and ask where they missed a threat. The teacher could reopen the position just before the mistake, let the learner play out alternatives on a board and offer a fresh position that tests the same idea.
