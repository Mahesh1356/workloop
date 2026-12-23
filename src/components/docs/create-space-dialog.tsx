"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { errorText } from "@/lib/client/action-toast";
import { Globe, Lock } from "lucide-react";
import type { CreateDialogProps } from "@/components/app/shell/create-dialogs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ButtonSpinner } from "@/components/common/pending-button";
import { ChoiceCards } from "@/components/projects/form-bits";
import { post } from "@/lib/client/api";
import { useInvalidateDocs } from "./hooks";
import { SpaceIconPicker } from "./pickers";
import type { Visibility } from "./types";

export const SPACE_VISIBILITY = [
  { value: "workspace" as const, title: "Workspace", description: "Every member can read and edit. Guests only if you add them.", icon: <Globe /> },
  { value: "private" as const, title: "Private", description: "Only people and teams you add can see it.", icon: <Lock /> },
];

/** New docs space (opened from the sidebar, the command menu or the Docs page). */
export function CreateSpaceDialog({ open, onOpenChange, defaults }: CreateDialogProps) {
  const router = useRouter();
  const invalidate = useInvalidateDocs();
  const [name, setName] = useState(typeof defaults?.name === "string" ? defaults.name : "");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState<string>("book-open");
  const [visibility, setVisibility] = useState<Visibility>("workspace");
  const [touched, setTouched] = useState(false);
  const [previewId] = useState(() => Math.random().toString(36).slice(2));

  const create = useMutation({
    mutationFn: () =>
      post<{ space: { id: string; name: string } }>("/spaces", { name: name.trim(), description: description.trim() || null, icon, visibility }),
    onSuccess: ({ space }) => {
      invalidate();
      toast.success(`${space.name} is ready`, { description: "Add your first page to get started." });
      onOpenChange(false);
      router.push(`/docs/${space.id}`);
    },
    onError: (e) => toast.error(errorText(e, "Couldn't create the space")),
  });

  const valid = name.trim().length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] gap-0 overflow-y-auto p-0 sm:max-w-lg">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setTouched(true);
            if (valid && !create.isPending) create.mutate();
          }}
        >
          <DialogHeader className="border-b px-5 py-4">
            <DialogTitle>New docs space</DialogTitle>
            <DialogDescription>A space holds a tree of pages: specs, meeting notes, runbooks, a team handbook.</DialogDescription>
          </DialogHeader>
          <div className="space-y-5 px-5 py-5">
            <div className="flex items-start gap-3">
              <SpaceIconPicker id={previewId} value={icon} onChange={setIcon} />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Label htmlFor="ns-name">Name</Label>
                <Input
                  id="ns-name"
                  autoFocus
                  value={name}
                  maxLength={120}
                  placeholder="e.g. Engineering handbook"
                  onChange={(e) => setName(e.target.value)}
                  aria-invalid={touched && !valid}
                />
                {touched && !valid ? <p className="text-xs text-destructive">Enter a name</p> : null}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ns-desc">
                Description <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Textarea id="ns-desc" rows={2} maxLength={2000} value={description} placeholder="What lives in this space?" onChange={(e) => setDescription(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Who can see it?</Label>
              <ChoiceCards name="Visibility" value={visibility} onChange={setVisibility} options={SPACE_VISIBILITY} />
            </div>
          </div>
          <DialogFooter className="border-t px-5 py-3">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? <ButtonSpinner /> : null} Create space
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
