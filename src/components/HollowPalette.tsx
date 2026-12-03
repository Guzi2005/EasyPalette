import React from "react";

interface HollowPaletteProps {
  className?: string;
  style?: React.CSSProperties;
  color?: string;
  fillColor?: string;
}

export function HollowPalette({ className, style, color, fillColor }: HollowPaletteProps) {
  const isFilled = fillColor && fillColor !== "none" && fillColor !== "";
  
  return (
    <svg 
      xmlns="http://www.w3.org/2000/svg" 
      viewBox="0 0 24 24" 
      className={className}
      style={style}
      fill="none" 
      stroke={color || "currentColor"} 
      strokeWidth="1.8" 
      strokeLinecap="round" 
      strokeLinejoin="round"
    >
      {/* Ribbed cap at top */}
      <rect x="10" y="2" width="4" height="3" rx="0.5" />
      
      {/* Neck thread */}
      <path d="M11 5v1.5h2V5" />
      
      {/* Main tube body with slanted shoulders */}
      <path d="M7.5 9.5L10 6.5h4l2.5 3V18c0 .8-.7 1.5-1.5 1.5H9c-.8 0-1.5-.7-1.5-1.5V9.5z" />
      
      {/* Crimped flat roll at the very bottom */}
      <rect x="6.5" y="18" width="11" height="2.5" rx="0.5" />
      
      {/* Central paint color label droplet / circle inside */}
      <circle 
        cx="12" 
        cy="13" 
        r="2.2" 
        fill={isFilled ? fillColor : "currentColor"} 
        stroke={isFilled ? (color || "currentColor") : "none"}
        strokeWidth="1"
      />
    </svg>
  );
}
