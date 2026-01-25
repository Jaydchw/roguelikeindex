"use client";

import { useState } from "react";
import { FunnelIcon, XIcon, CaretDown, CaretUp } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Tag } from "@/lib/types";

interface GameFiltersProps {
  availableTags: Tag[];
  selectedTags: string[];
  selectedCombat: string[];
  selectedNarrative: string[];
  minRating: number[];
  complexity: number[];
  difficulty: number[];
  replayability: number[];
  synergy: number[];
  rng: number[];
  friendliness: number[];
  metaProgression: boolean;
  deckVerified: boolean;
  hasActiveFilters: boolean;
  onTagToggle: (tag: string) => void;
  onCombatToggle: (type: string) => void;
  onNarrativeToggle: (type: string) => void;
  onMinRatingChange: (val: number[]) => void;
  onComplexityChange: (val: number[]) => void;
  onDifficultyChange: (val: number[]) => void;
  onReplayabilityChange: (val: number[]) => void;
  onSynergyChange: (val: number[]) => void;
  onRngChange: (val: number[]) => void;
  onFriendlinessChange: (val: number[]) => void;
  onMetaProgressionChange: (val: boolean) => void;
  onDeckVerifiedChange: (val: boolean) => void;
  onClearFilters: () => void;
}

export function GameFilters({
  availableTags,
  selectedTags,
  selectedCombat,
  selectedNarrative,
  minRating,
  complexity,
  difficulty,
  replayability,
  synergy,
  rng,
  friendliness,
  metaProgression,
  deckVerified,
  hasActiveFilters,
  onTagToggle,
  onCombatToggle,
  onNarrativeToggle,
  onMinRatingChange,
  onComplexityChange,
  onDifficultyChange,
  onReplayabilityChange,
  onSynergyChange,
  onRngChange,
  onFriendlinessChange,
  onMetaProgressionChange,
  onDeckVerifiedChange,
  onClearFilters,
}: GameFiltersProps) {
  const combatTypes = ["Turn-Based", "Real-Time", "Auto-Battler"];
  const narrativeTypes = ["None", "Environmental", "Light", "Story-Rich"];

  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    tags: true,
    combat: true,
    stats: true,
    features: true,
  });

  const toggleSection = (section: string) => {
    setOpenSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const renderStatSlider = (
    label: string,
    value: number[],
    onChange: (val: number[]) => void,
    max: number = 10,
    step: number = 1,
  ) => (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-muted-foreground">
          {label}
        </span>
        <span className="text-xs font-bold text-primary">{value[0]}+</span>
      </div>
      <Slider
        value={value}
        onValueChange={onChange}
        max={max}
        step={step}
        className="cursor-pointer"
      />
    </div>
  );

  return (
    <div className="sticky pr-2 space-y-4 top-24 max-h-[calc(100vh-8rem)] overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2 text-sm font-bold tracking-widest uppercase text-primary">
          <FunnelIcon size={16} weight="bold" /> Filters
        </div>
        {hasActiveFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onClearFilters}
            className="h-6 px-2 text-xs cursor-pointer text-muted-foreground hover:text-foreground"
          >
            Clear All <XIcon size={12} className="ml-1" />
          </Button>
        )}
      </div>

      <Collapsible
        open={openSections.tags}
        onOpenChange={() => toggleSection("tags")}
        className="space-y-2"
      >
        <CollapsibleTrigger className="flex items-center justify-between w-full text-sm font-semibold hover:text-primary">
          Tags
          {openSections.tags ? <CaretUp size={14} /> : <CaretDown size={14} />}
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-3">
          <div className="max-h-36 overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:'none'] [scrollbar-width:'none'] pt-2">
            <div className="flex flex-wrap gap-2">
              {availableTags.map((tag) => (
                <button
                  key={tag.id}
                  onClick={() => onTagToggle(tag.name)}
                  className={`text-xs px-3 py-1.5 rounded-md transition-all border cursor-pointer ${
                    selectedTags.includes(tag.name)
                      ? "bg-primary text-primary-foreground border-primary font-medium shadow-sm"
                      : "bg-background text-muted-foreground border-border hover:border-primary/50 hover:text-foreground"
                  }`}
                >
                  {tag.name}
                </button>
              ))}
            </div>
          </div>
        </CollapsibleContent>
      </Collapsible>

      <Separator />

      <Collapsible
        open={openSections.combat}
        onOpenChange={() => toggleSection("combat")}
        className="space-y-2"
      >
        <CollapsibleTrigger className="flex items-center justify-between w-full text-sm font-semibold hover:text-primary">
          Style & Narrative
          {openSections.combat ? (
            <CaretUp size={14} />
          ) : (
            <CaretDown size={14} />
          )}
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-4 pt-2">
          <div className="space-y-2">
            <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
              Combat
            </Label>
            {combatTypes.map((type) => (
              <div key={type} className="flex items-center space-x-2">
                <Checkbox
                  id={type}
                  checked={selectedCombat.includes(type)}
                  onCheckedChange={() => onCombatToggle(type)}
                  className="cursor-pointer"
                />
                <Label
                  htmlFor={type}
                  className="text-sm font-normal cursor-pointer text-muted-foreground peer-data-[state=checked]:text-foreground"
                >
                  {type}
                </Label>
              </div>
            ))}
          </div>
          <div className="space-y-2">
            <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
              Narrative
            </Label>
            {narrativeTypes.map((type) => (
              <div key={type} className="flex items-center space-x-2">
                <Checkbox
                  id={type}
                  checked={selectedNarrative.includes(type)}
                  onCheckedChange={() => onNarrativeToggle(type)}
                  className="cursor-pointer"
                />
                <Label
                  htmlFor={type}
                  className="text-sm font-normal cursor-pointer text-muted-foreground peer-data-[state=checked]:text-foreground"
                >
                  {type}
                </Label>
              </div>
            ))}
          </div>
        </CollapsibleContent>
      </Collapsible>

      <Separator />

      <Collapsible
        open={openSections.stats}
        onOpenChange={() => toggleSection("stats")}
        className="space-y-2"
      >
        <CollapsibleTrigger className="flex items-center justify-between w-full text-sm font-semibold hover:text-primary">
          Game Stats
          {openSections.stats ? <CaretUp size={14} /> : <CaretDown size={14} />}
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-6 pt-2">
          {renderStatSlider("Min Rating", minRating, onMinRatingChange, 5, 0.5)}
          {renderStatSlider("Difficulty", difficulty, onDifficultyChange)}
          {renderStatSlider("Complexity", complexity, onComplexityChange)}
          {renderStatSlider(
            "Replayability",
            replayability,
            onReplayabilityChange,
          )}
          {renderStatSlider("Synergy Depth", synergy, onSynergyChange)}
          {renderStatSlider(
            "User Friendliness",
            friendliness,
            onFriendlinessChange,
          )}
          {renderStatSlider("RNG Reliance", rng, onRngChange)}
        </CollapsibleContent>
      </Collapsible>

      <Separator />

      <Collapsible
        open={openSections.features}
        onOpenChange={() => toggleSection("features")}
        className="space-y-2"
      >
        <CollapsibleTrigger className="flex items-center justify-between w-full text-sm font-semibold hover:text-primary">
          Features
          {openSections.features ? (
            <CaretUp size={14} />
          ) : (
            <CaretDown size={14} />
          )}
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-4 pt-2">
          <div className="flex items-center justify-between">
            <Label
              htmlFor="meta-prog"
              className="text-sm font-medium cursor-pointer text-muted-foreground"
            >
              Meta Progression
            </Label>
            <Switch
              id="meta-prog"
              checked={metaProgression}
              onCheckedChange={onMetaProgressionChange}
              className="cursor-pointer"
            />
          </div>
          <div className="flex items-center justify-between">
            <Label
              htmlFor="deck-verified"
              className="text-sm font-medium cursor-pointer text-muted-foreground"
            >
              Deck Verified
            </Label>
            <Switch
              id="deck-verified"
              checked={deckVerified}
              onCheckedChange={onDeckVerifiedChange}
              className="cursor-pointer"
            />
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
