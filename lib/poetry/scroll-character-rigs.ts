type Point = readonly [x: number, y: number];
type Region = readonly [left: number, top: number, right: number, bottom: number];
type Key = readonly [time: number, x?: number, y?: number, angle?: number, contact?: number];

export interface ScrollBone {
  pivot: Point;
  core: Region;
  feather: Region;
  keys: readonly Key[];
  parent?: number;
  contact?: { bone: number; from: Point; to: Point };
}

export interface ScrollCharacterRig {
  duration: number;
  bones: readonly ScrollBone[];
}

// Coordinates refer to the transparent idle paintings. Each core follows one bone
// rigidly. Feathering is confined to the adjoining neck, sleeve or cloth folds.
// Keyframe angles are in degrees, with zero at both ends of each gesture.
export const scrollCharacterRigs: Partial<Record<string, ScrollCharacterRig>> = {
  'wang-wei': {
    duration: 3850,
    bones: [
      {
        pivot: [122, 147],
        core: [91, 72, 145, 103],
        feather: [32, 16, 35, 54],
        keys: [[0], [0.28, 0, -1, -1.5], [0.58, 1, -1, -0.7], [1]],
      },
      {
        parent: 0,
        pivot: [117, 73],
        core: [76, 10, 138, 66],
        feather: [12, 8, 10, 27],
        keys: [[0], [0.26, 0, -1, -7], [0.55, 0, -1, -5], [0.74, 0, 0, 2], [1]],
      },
    ],
  },
  'li-bai': {
    duration: 4600,
    bones: [
      {
        pivot: [209, 76],
        core: [193, 13, 241, 70],
        feather: [6, 6, 30, 30],
        keys: [[0], [0.18, 0, 1, 2], [0.5, 1, -1, -6], [0.66, 1, -1, -5], [1]],
      },
      {
        pivot: [145, 104],
        core: [147, 47, 193, 79],
        feather: [25, 12, 19, 34],
        contact: { bone: 0, from: [192, 58], to: [195, 55] },
        keys: [[0], [0.18, -1, 2, -1], [0.5, -3, -2, 2, 1], [0.66, -2, -1, 2, 0.95], [1]],
      },
      {
        parent: 0,
        pivot: [234, 69],
        core: [252, 74, 266, 94],
        feather: [17, 13, 10, 21],
        keys: [[0], [0.31, -1, 3, 4], [0.59, 2, -2, -5], [0.81, 0, 1, 2], [1]],
      },
    ],
  },
  'du-fu': {
    duration: 4550,
    bones: [
      {
        pivot: [88, 182],
        core: [53, 72, 109, 120],
        feather: [20, 19, 26, 55],
        keys: [[0], [0.23, 1, 0, 1], [0.49, -2, 0, -3], [0.75, -1, 0, -1], [1]],
      },
      {
        parent: 0,
        pivot: [92, 91],
        core: [62, 18, 114, 80],
        feather: [17, 9, 10, 26],
        keys: [[0], [0.21, 0, 1, 4], [0.57, 0, -1, -8], [0.76, 0, 0, -5], [1]],
      },
      {
        pivot: [65, 147],
        core: [43, 183, 62, 218],
        feather: [16, 20, 25, 35],
        keys: [[0], [0.35, -4, -2, 1], [0.65, -1, 2, 2], [1]],
      },
    ],
  },
  'qu-yuan': {
    duration: 4720,
    bones: [
      {
        pivot: [153, 220],
        core: [113, 83, 170, 160],
        feather: [37, 24, 22, 58],
        keys: [[0], [0.34, 1, -1, 2], [0.57, 2, 0, 4], [0.74, 1, 0, 2], [1]],
      },
      {
        parent: 0,
        pivot: [159, 82],
        core: [143, 13, 183, 74],
        feather: [17, 9, 8, 24],
        keys: [[0], [0.33, 1, 1, 7], [0.55, 1, 2, 9], [0.73, 1, 1, 5], [1]],
      },
      {
        parent: 0,
        pivot: [165, 128],
        core: [186, 77, 231, 121],
        feather: [5, 5, 12, 36],
        keys: [
          [0],
          [0.18, 1, -2, 1],
          [0.47, -4, -8, -4],
          [0.65, -4, -7, -3],
          [0.83, -1, -4, -1],
          [1],
        ],
      },
      {
        pivot: [101, 183],
        core: [18, 144, 67, 184],
        feather: [16, 27, 36, 35],
        keys: [[0], [0.29, -1, 5, -2], [0.57, -2, -2, 3], [0.79, 0, 2, 0], [1]],
      },
    ],
  },
  'cao-zhi': {
    duration: 4140,
    bones: [
      {
        pivot: [101, 168],
        core: [68, 53, 113, 122],
        feather: [28, 19, 21, 48],
        keys: [[0], [0.26, 0, -1, -0.7], [0.5, 1, -2, 1.6], [0.71, 0, -1, 0.5], [1]],
      },
      {
        parent: 0,
        pivot: [99, 57],
        core: [65, 6, 114, 52],
        feather: [7, 6, 9, 27],
        keys: [[0], [0.23, 0, 0, 3], [0.52, 0, -1, -8], [0.69, 0, -1, -6], [1]],
      },
      {
        parent: 1,
        pivot: [69, 38],
        core: [40, 48, 53, 62],
        feather: [14, 18, 16, 15],
        keys: [[0], [0.3, -1, 4, -4], [0.59, 0, -2, 3], [0.83, 0, 1, -1], [1]],
      },
    ],
  },
  'wang-bo': {
    duration: 4920,
    bones: [
      {
        pivot: [210, 157],
        core: [168, 74, 239, 103],
        feather: [24, 12, 26, 32],
        keys: [[0], [0.34, -1, 1, -1], [0.63, -1, 1, -1.5], [1]],
      },
      {
        parent: 0,
        pivot: [201, 83],
        core: [179, 25, 241, 78],
        feather: [13, 12, 5, 26],
        keys: [[0], [0.15, 0, 0, 3], [0.4, -1, 1, -10], [0.68, 0, 1, -7], [1]],
      },
      {
        pivot: [130, 141],
        core: [98, 94, 128, 154],
        feather: [22, 13, 53, 30],
        keys: [
          [0],
          [0.17, -1, -4, -3],
          [0.36, 2, 8, -2],
          [0.49, 7, 9, 3],
          [0.59, 9, 2, 4],
          [0.7, 11, 8, 1],
          [0.77, 13, 6, 3],
          [0.88, 9, -3, 3],
          [1],
        ],
      },
    ],
  },
  'li-qingzhao': {
    duration: 4530,
    bones: [
      {
        pivot: [111, 161],
        core: [87, 81, 126, 111],
        feather: [14, 19, 18, 37],
        keys: [[0], [0.3, 0, 0, 1], [0.5, 1, 0, 2.5], [0.66, 1, 0, 2], [1]],
      },
      {
        parent: 0,
        pivot: [125, 78],
        core: [102, 19, 155, 75],
        feather: [8, 10, 9, 13],
        keys: [[0], [0.18, 0, 0, -2], [0.45, 1, 2, 4], [0.63, 1, 2, 4], [0.81, 0, 0, 2], [1]],
      },
      {
        parent: 0,
        pivot: [129, 111],
        core: [142, 81, 165, 108],
        feather: [10, 4, 16, 50],
        contact: { bone: 1, from: [151, 88], to: [143, 70] },
        keys: [
          [0],
          [0.2, 0, -1, -2, 0.12],
          [0.46, 0, 0, -11, 1],
          [0.6, 0, 0, -9, 1],
          [0.73, 1, 0, -5, 0.62],
          [1],
        ],
      },
    ],
  },
  'xin-qiji': {
    duration: 4770,
    bones: [
      {
        pivot: [97, 101],
        core: [61, 50, 119, 74],
        feather: [26, 12, 33, 21],
        keys: [[0], [0.22, 0, 0, 1], [0.5, 0, -1, 3], [0.73, 0, 0, 1], [1]],
      },
      {
        parent: 0,
        pivot: [96, 64],
        core: [73, 10, 118, 62],
        feather: [14, 10, 14, 19],
        keys: [[0], [0.35, 0, 0, 6], [0.53, 0, 0, 7], [0.76, 0, 0, 2], [1]],
      },
      // The blade and both hands share one hinge. The desk stays on the front layer.
      {
        pivot: [89, 96],
        core: [72, 83, 172, 107],
        feather: [26, 24, 11, 13],
        keys: [[0], [0.2, -1, 0, 1], [0.43, 1, -1, -6], [0.61, 2, -2, -5], [0.82, 0, 0, -1], [1]],
      },
    ],
  },
  'nalan-xingde': {
    duration: 4820,
    bones: [
      {
        pivot: [136, 67],
        core: [111, 14, 151, 59],
        feather: [13, 10, 10, 26],
        keys: [[0], [0.24, 0, 0, 5], [0.51, 0, -1, -11], [0.65, 0, -1, -9], [1]],
      },
      {
        pivot: [146, 103],
        core: [148, 64, 189, 103],
        feather: [15, 9, 11, 29],
        keys: [[0], [0.22, -1, -1, -2], [0.5, 0, 3, 5], [0.68, 0, 3, 4], [1]],
      },
      {
        pivot: [97, 152],
        core: [16, 177, 53, 218],
        feather: [12, 38, 51, 39],
        keys: [[0], [0.37, -1, -2, 4], [0.57, 0, 3, -5], [0.8, 1, -1, 1], [1]],
      },
    ],
  },
};
