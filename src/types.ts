export interface UploadedImage {
  id: string;
  name: string;
  url: string;
  width: number;
  height: number;
}

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface PaletteColor {
  hex: string;
  rgb: RGB;
  x: number; // percentage coordinate 0-100 on the original image
  y: number; // percentage coordinate 0-100 on the original image
  imageIndex: number; // index of the source image in the list
  imageName: string;
  proportion?: number; // percentage of the image this color occupies (0 to 1)
  nineToneCoord?: [number, number]; // [ds, dl] relative coordinates in the 3x3 grid (-1 to 1)
}
