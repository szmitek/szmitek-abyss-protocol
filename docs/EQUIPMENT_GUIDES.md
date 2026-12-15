# Training guides for equipment sessions

This change extends the existing in-workout preview. It adds 18 original
schematic demonstrations, two positions and short cues. Playback is optional
and the two still positions remain available when motion is reduced. Side
views project paired limbs onto one plane. For alternating movements the
example shows one side and the cue explains when to switch. The exercise
catalog, prescriptions, substitutions, equipment rules, exclusions, storage
and XP logic remain unchanged.

## Repeatable synthetic coverage

Run `node --experimental-strip-types --test tests/guideCoverage.test.ts tests/trainingGuides.test.ts`
on Node 24. Compare the same generated plans on #66 (`d52e481`) and this
change. Coverage means every selected exercise has an existing sprite,
rig pose or technique guide. The unit of the last two columns is one
scheduled session within a generated week. These overlap the daily
sample and should not be added to it.

| Profile | Daily before | Daily after | Weekly sessions before | Weekly sessions after |
| --- | ---: | ---: | ---: | ---: |
| General, no gear | 120/120 | 120/120 | 120/480 | 480/480 |
| Short strength, no gear | 120/120 | 120/120 | 480/840 | 840/840 |
| Conditioning, bands and mat available | 110/120 | 120/120 | 110/480 | 480/480 |
| Muscle, dumbbells and bench | 60/120 | 120/120 | 60/480 | 480/480 |
| Strength, cable station and chest and leg press machines | 3/120 | 120/120 | 3/480 | 480/480 |
| Mobility, mat | 120/120 | 120/120 | 120/480 | 480/480 |
| Total | 533/720 | 720/720 | 893/3240 | 3240/3240 |

The six dates, five profile IDs, with/without a prior session and clear vs
limited calibration with four exclusions match the previous audit. Guided
daily slots increased from 4,057 to 4,560 of 4,560. Goblet squats, leg
presses, chest presses and standing rows each appeared 60 times without
guides. The conditioning preset lacked calf and prone Y raises. No exercise
in this catalog actually requires resistance bands. After the first 17
guides, only chin tucks still lacked a demonstration in the weekly sample.

Separate checks cover the original 200 first-day beginner plans and 310
ten-minute beginner strength starts with dumbbells (October 2026, ten IDs,
daily schedule, clear calibration, no history). All are synthetic. These
are generated prescriptions, not thousands of completed sessions or an
estimate of coverage for every player. Later readiness, substitutions or
additional equipment can still expose gaps.

## Technique checks

Each new loop is sampled at 201 phases. Tests check contacts, floor clearance,
equipment paths and static endpoints. The leg press uses a horizontal sled.
The knee angle checks describe the illustration only. They are not individual
range-of-motion targets. The guides do not assess a player's actual form.

Reference instructions and demonstrations were used to check movement
direction and setup. No footage, illustrations or third-party assets are
embedded and these links are documentation only.

- [ACE seated leg press](https://www.acefitness.org/resources/everyone/exercise-library/154/seated-leg-press/), [Mayo Clinic machine chest press](https://www.mayoclinic.org/healthy-lifestyle/fitness/multimedia/chest-press/vid-20084687) and [standing cable row](https://www.strongermobileapp.com/exercises/cable-row).
- [ACE goblet squat](https://www.acefitness.org/resources/everyone/exercise-library/362/goblet-squat/), [chest press](https://www.acefitness.org/resources/everyone/exercise-library/19/chest-press/), [seated press](https://www.acefitness.org/resources/everyone/exercise-library/45/seated-overhead-press/) and [Muscle & Strength floor press](https://www.muscleandstrength.com/exercises/dumbbell-floor-press.html).
- [NASM dumbbell Romanian deadlift](https://www.nasm.org/resource-center/exercise-library/dumbbell-romanian-deadlift) and [Mayo Clinic curl](https://www.mayoclinic.org/healthy-lifestyle/fitness/multimedia/biceps-curl/vid-20084675).
- [NHS heel raises](https://www.torbayandsouthdevon.nhs.uk/uploads/25302.pdf), [posture and chin tuck](https://www.bedfordshirehospitals.nhs.uk/wp-content/uploads/2020/07/ROS-exercises-to-help-with-posture-fact-sheet-february-2019.pdf) and [prone Y raise](https://adaptivperformance.co.uk/exercises/prone-y-raise).
- [ACE lateral lunge](https://www.acefitness.org/resources/everyone/exercise-library/364/lateral-lunge/), [supermans](https://www.acefitness.org/resources/everyone/exercise-library/9/supermans/), [supine bicycles](https://www.acefitness.org/resources/everyone/exercise-library/241/supine-bicycle-crunches/) and [inchworms](https://www.acefitness.org/resources/everyone/exercise-library/254/inchworms/).
- [Close-grip push-up](https://www.muscleandstrength.com/exercises/close-grip-push-up.html) and [squat thrust with step-back option](https://www.repcountapp.com/exercises/squat-thrust).

## Remaining catalog gaps

59 of 94 exercises have guides. These 35 still use the visible text-only
fallback. The no-match state remains in place when the eligible pool is empty.

- Equipment — `machine-lat-pulldown`, `barbell-rdl`, `barbell-bench-press`.
- Push and plank — `walkout-shoulder-tap`, `wide-pushup`, `diamond-pushup`, `archer-pushup`, `plank-shoulder-tap`, `plank-up-down`, `side-plank`.
- Lower body — `cossack-squat`, `single-calf-raise`, `bridge-march`, `single-leg-bridge`, `hamstring-walkout`.
- Core and back — `reverse-crunch`, `leg-raise`, `hollow-hold`, `reverse-snow-angel`, `swimmer`.
- Conditioning — `jumping-jack`, `mountain-climber`, `cross-body-climber`, `burpee`, `skater-jump`, `lateral-shuffle`.
- Mobility — `child-pose-reach`, `world-greatest-stretch`, `hip-flexor-stretch`, `hamstring-sweep`, `figure-four-stretch`, `ninety-ninety-hip-switch`, `thoracic-rotation`, `ankle-rock`, `cobra-to-child`.
