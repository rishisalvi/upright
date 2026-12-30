---
name: posture-cv
description: How the posture app turns webcam landmarks into signals, distance, slouch score and states. Use when touching MediaPipe, calibration, distance, scoring, smoothing, false alarms or their tests.
---

# Posture CV

A front webcam cannot see true neck or spine angle. Never display a "neck angle". Compare the user with their own calibrated baseline.

## MediaPipe (@mediapipe/tasks-vision 1.5, checked against its type definitions)

- Face Landmarker + Pose Landmarker lite. `runningMode: 'VIDEO'`, `detectForVideo(video, performance.now())`; synchronous, timestamps must increase.
- The default fileset and models come from a CDN. Always pass our own `{ wasmLoaderPath, wasmBinaryPath }` and local model paths.
- Landmarks are normalized per axis. Convert to one unit (fraction of frame height) before measuring lengths.
- `outputFacialTransformationMatrixes` gives a column-major 4x4 used for head pitch, turn and roll.
- Pose returns guesses for shoulders outside the frame: require visibility and in-frame position.

## Calibration (about 60 s, redo any time)

1. Guide the user into the ergonomics-rules setup.
2. They type the tape-measured eye-to-screen distance, eye height and screen-top height above the desk.
3. Record 5 s sitting well, 5 s slouched, 5 s leaning in.
4. Put thresholds between good and bad samples. If they overlap, say so and suggest moving the camera or adding light.
5. Save a profile per camera and seating position.

Camera tilt is unknown, so height advice uses tape measurements; label camera estimates "approximate". The camera is in the laptop lid, so changing the lid angle shifts eye height in frame.

## Distance

- `distance = calibrated_distance * calibrated_face_size / current_face_size`, corrected for head turn.
- Without a tape measure: iris width, about 11.7 mm in most adults. Label "approximate".
- Defaults: warn under 50 cm, strong warning under 40 cm. Both adjustable.

## Slouch score (0-100, change against baseline)

- Ear-to-shoulder vertical gap / shoulder width (shrinks when sinking or hunching)
- Face size / shoulder width (grows when the head juts forward)
- Eye height in frame
- Head pitch and shoulder tilt

Rolling the chair back must not count as slouching: use ratios. Shoulders out of view: face signals only, lower confidence.

## False alarms

- Smooth over about 2 s. Different thresholds for entering and leaving a bad state.
- Alert after 10 s of continuous bad posture (adjustable). Ignore drinking, stretching, looking down.
- User leaves: pause silently. Several faces: track the best match to calibration.
- States: good, slouching, too_close, away, low_confidence, paused. Never alert in the last three.

## Running

- Hidden window, `backgroundThrottling: false`, timer-driven, never requestAnimationFrame.
- In the background: 1 check a second while posture holds steady, good or bad, 3 as soon as a frame disagrees with the current state, camera track at 5 fps (the MacBook camera itself cannot run below 15). 3 checks with the window open or uncalibrated, 10 while locked, camera at 15 fps. Under 5% average total CPU; measure all app processes and report the real figure.
- Pause stops every camera track.
- Never save frames. Tests use recorded landmark data, not video.

## Done when (report real results, never loosen a target)

- Distance within 5 cm of tape at 40, 60 and 80 cm.
- 10-minute test: at least 9 of 10 deliberate slouches caught within 15 s, at most 1 false alarm.
- 2 hours without a crash or growing memory.
