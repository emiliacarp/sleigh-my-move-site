// vision.js — MediaPipe, loaded from this site only (vendor/ and models/, see tools/vendor.sh). Nothing is fetched
// from anywhere else, and no picture leaves the device: images and camera frames go into the wasm here and only
// numbers (landmarks) come out.
let filesetP = null, faceP = null, poseP = null;
const base = new URL('../', import.meta.url);

async function fileset() {
  if (!filesetP) filesetP = (async () => {
    const mp = await import('../vendor/mediapipe/vision_bundle.mjs');
    const files = await mp.FilesetResolver.forVisionTasks(new URL('vendor/mediapipe', base).href);
    return { mp, files };
  })();
  return filesetP;
}

/** The face landmarker (478 points per face), for still photos. */
export async function faceLandmarker() {
  if (!faceP) faceP = (async () => {
    const { mp, files } = await fileset();
    const make = (delegate) => mp.FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: new URL('models/face_landmarker.task', base).href, delegate },
      runningMode: 'IMAGE', numFaces: 4, minFaceDetectionConfidence: 0.4, minFacePresenceConfidence: 0.4,
    });
    try { return await make('GPU'); } catch { return await make('CPU'); }
  })();
  return faceP;
}

/** The pose landmarker (33 points), for the camera, frame by frame. */
export async function poseLandmarker() {
  if (!poseP) poseP = (async () => {
    const { mp, files } = await fileset();
    const make = (delegate) => mp.PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: new URL('models/pose_landmarker_lite.task', base).href, delegate },
      runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    try { return await make('GPU'); } catch { return await make('CPU'); }
  })();
  return poseP;
}
