import React, { useRef } from "react";
import { getPetProfile } from "../data/pets";
import { CatMood } from "../types";

interface BlackCatProps {
  petId?: string;
  mood: CatMood;
  facingLeft?: boolean;
  onClick: () => void;
  onHoverChange?: (hovered: boolean) => void;
  onDragStart?: (screenX: number, screenY: number) => void;
  onDragMove?: (screenX: number, screenY: number) => void;
  onDragEnd?: () => void;
}

const DRAG_THRESHOLD_PX = 16;

export const BlackCat: React.FC<BlackCatProps> = ({
  petId,
  mood,
  facingLeft = false,
  onClick,
  onHoverChange,
  onDragStart,
  onDragMove,
  onDragEnd,
}) => {
  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    dragging: boolean;
  } | null>(null);

  const profile = getPetProfile(petId);
  const activeSrc = profile.animations[mood] ?? profile.animations.walk;

  return (
    <div
      className={`cat-container mood-${mood}`}
      onPointerEnter={() => onHoverChange?.(true)}
      onPointerLeave={() => onHoverChange?.(false)}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        dragStateRef.current = {
          startX: e.screenX,
          startY: e.screenY,
          dragging: false,
        };
      }}
      onPointerMove={(e) => {
        const state = dragStateRef.current;
        if (!state) return;

        if (!state.dragging) {
          const dx = Math.abs(e.screenX - state.startX);
          const dy = Math.abs(e.screenY - state.startY);
          if (dx > DRAG_THRESHOLD_PX || dy > DRAG_THRESHOLD_PX) {
            state.dragging = true;
            onDragStart?.(state.startX, state.startY);
          }
        }

        if (state.dragging) {
          onDragMove?.(e.screenX, e.screenY);
        }
      }}
      onPointerUp={(e) => {
        const state = dragStateRef.current;
        if (!state) return;
        dragStateRef.current = null;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }

        if (state.dragging) {
          onDragEnd?.();
        } else {
          onClick();
        }
      }}
      onPointerCancel={() => {
        const state = dragStateRef.current;
        if (!state) return;
        dragStateRef.current = null;
        if (state.dragging) {
          onDragEnd?.();
        }
      }}
    >
      <div
        className="cat-flip"
        style={{
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center",
          transform: facingLeft ? "scaleX(-1)" : "scaleX(1)",
        }}
      >
        <img
          src={activeSrc}
          alt={`${profile.defaultName} ${mood}`}
          draggable={false}
          style={{
            width: "90px",
            height: "90px",
            display: "block",
            pointerEvents: "none",
          }}
        />
      </div>
    </div>
  );
};
