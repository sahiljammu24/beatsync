import React from "react";
import { cn } from "@/lib/utils";
import { useCanMutate, useGlobalStore } from "@/store/global";
import { usePendingRemovals } from "@/store/removeTrack";
import { AnimatePresence, motion } from "motion/react";
import { AudioUploaderMinimal } from "./AudioUploaderMinimal";
import LoadDefaultTracksButton from "./LoadDefaultTracksButton";
import {
  closestCenter,
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { restrictToVerticalAxis, restrictToWindowEdges } from "@dnd-kit/modifiers";
import { QueueSortableItem } from "./QueueSortableItem";

export const Queue = ({ className, ...rest }: React.ComponentProps<"div">) => {
  const audioSources = useGlobalStore((state) => state.audioSources);
  const isInitingSystem = useGlobalStore((state) => state.isInitingSystem);
  const broadcastReorder = useGlobalStore((state) => state.broadcastReorder);
  const canMutate = useCanMutate();
  const pendingRemovals = usePendingRemovals((state) => state.urls);
  const visibleSources = audioSources.filter((src) => !pendingRemovals.includes(src.source.url));
  // socket handled by child button component when needed

  const sensors = useSensors(
    useSensor(MouseSensor),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: 250,
        tolerance: 5,
      },
    }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  function handleDragEnd(event: DragEndEvent): void {
    if (!canMutate) return;
    const { active, over } = event;
    if (!over) return;
    if (active.id !== over.id) {
      const oldIndex = audioSources.findIndex((src) => src.source.url === active.id);
      const newIndex = audioSources.findIndex((src) => src.source.url === over.id);
      const newAudioSources = arrayMove(audioSources, oldIndex, newIndex);

      const modified = newAudioSources.map((it) => ({ url: it.source.url }));
      broadcastReorder(modified);
    }
  }

  return (
    <div className={cn("", className)} {...rest}>
      {visibleSources.length > 0 && (
        <div className="mb-2 flex items-baseline gap-2 px-1">
          <h2 className="text-sm font-semibold text-white">Queue</h2>
          <span className="text-xs text-neutral-400">
            {visibleSources.length} {visibleSources.length === 1 ? "song" : "songs"}
          </span>
        </div>
      )}
      {!canMutate && visibleSources.length > 0 && (
        <p className="mb-2 px-1 text-xs text-neutral-400">Choose a song to ask an admin to play it.</p>
      )}
      <div className="space-y-1">
        {visibleSources.length > 0 ? (
          canMutate ? (
            <DndContext
              sensors={sensors}
              onDragEnd={handleDragEnd}
              collisionDetection={closestCenter}
              modifiers={[restrictToVerticalAxis, restrictToWindowEdges]}
            >
              <SortableContext
                items={visibleSources.map((src) => src.source.url)}
                strategy={verticalListSortingStrategy}
              >
                <AnimatePresence initial={true}>
                  {/* Ensure keys are stable and unique even if duplicates attempted */}
                  {visibleSources.map((sourceState, index) => {
                    return (
                      <QueueSortableItem
                        key={sourceState.source.url}
                        id={sourceState.source.url}
                        sourceState={sourceState}
                        index={index}
                        canMutate={canMutate}
                      />
                    );
                  })}
                </AnimatePresence>
              </SortableContext>
            </DndContext>
          ) : (
            <AnimatePresence initial={true}>
              {/* Read-only view for non-admins */}
              {visibleSources.map((sourceState, index) => {
                return (
                  <QueueSortableItem
                    key={sourceState.source.url}
                    id={sourceState.source.url}
                    sourceState={sourceState}
                    index={index}
                    canMutate={canMutate}
                  />
                );
              })}
            </AnimatePresence>
          )
        ) : (
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="w-full text-center text-neutral-300 select-none flex flex-col items-center justify-center gap-3"
          >
            {isInitingSystem ? (
              "Loading songs..."
            ) : canMutate ? (
              <>
                <div className="mt-8 text-base font-medium text-white">Add the first song</div>
                <div className="w-full max-w-sm text-left">
                  <AudioUploaderMinimal />
                </div>
                <LoadDefaultTracksButton className="bg-transparent text-neutral-300 hover:text-white hover:shadow-none" />
              </>
            ) : (
              <div className="mt-8 text-sm text-neutral-400">Waiting for an admin to add a song</div>
            )}
          </motion.div>
        )}
        {canMutate && visibleSources.length > 0 && (
          <div className="-mx-2 pt-3 lg:hidden">
            <AudioUploaderMinimal />
          </div>
        )}
      </div>
    </div>
  );
};
