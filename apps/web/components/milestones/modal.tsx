/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { observer } from "mobx-react";
import { Button } from "@makeplane/propel/components/button";
import { Dialog, DialogContent } from "@makeplane/propel/components/dialog";
import { Field } from "@makeplane/propel/components/field";
import { Input, InputGroup } from "@makeplane/propel/components/input";
import { Select, SelectContent, SelectItem, SelectList, SelectTrigger } from "@makeplane/propel/components/select";
import { TextArea, TextAreaGroup } from "@makeplane/propel/components/text-area";
import { DueDateOutline } from "@makeplane/propel/icons";
import { DateSelect } from "@plane/blocks/property-select";
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
import type { IProjectMilestone, TProjectMilestoneStatus } from "@plane/types";
import { getDate, renderFormattedPayloadDate } from "@plane/utils";
import { getDialogInitialFocusProps } from "@/helpers/dialog";
import { useUserProfile } from "@/hooks/store/user";
import { projectMilestoneService, type TProjectMilestonePayload } from "@/services/project/project-milestone.service";

const STATUS_OPTIONS: TProjectMilestoneStatus[] = ["planned", "in_progress", "completed", "cancelled"];

type FormValues = {
  name: string;
  description: string;
  target_date: string | null;
  status: TProjectMilestoneStatus;
};

type Props = {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  workspaceSlug: string;
  projectId: string;
  data?: IProjectMilestone | null;
};

export const CreateUpdateMilestoneModal = observer(function CreateUpdateMilestoneModal({
  isOpen,
  onClose,
  onSaved,
  workspaceSlug,
  projectId,
  data,
}: Props) {
  const { t } = useTranslation();
  const { data: userProfile } = useUserProfile();

  const isUpdate = Boolean(data);
  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    defaultValues: {
      name: data?.name ?? "",
      description: data?.description ?? "",
      target_date: data?.target_date ?? null,
      status: data?.status ?? "planned",
    },
  });

  useEffect(() => {
    if (isOpen) {
      reset({
        name: data?.name ?? "",
        description: data?.description ?? "",
        target_date: data?.target_date ?? null,
        status: data?.status ?? "planned",
      });
    }
  }, [data, isOpen, reset]);

  const statusLabel = (s: TProjectMilestoneStatus) => t(`web.milestones.status_${s}`);

  const onSubmit = async (values: FormValues) => {
    const payload: TProjectMilestonePayload = {
      name: values.name.trim(),
      description: values.description.trim(),
      target_date: values.target_date || null,
      status: values.status,
    };
    try {
      if (data) {
        await projectMilestoneService.update(workspaceSlug, projectId, data.id, payload);
      } else {
        await projectMilestoneService.create(workspaceSlug, projectId, payload);
      }
      await onSaved();
      onClose();
      setToast({
        type: "success",
        title: t("toast.success"),
        message: isUpdate ? t("web.milestones.save") : t("web.milestones.create"),
      });
    } catch {
      setToast({
        type: "error",
        title: t("toast.error"),
        message: t("web.something_went_wrong_please_try_again"),
      });
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      disablePointerDismissal
    >
      <DialogContent
        data-milestone-dialog=""
        {...getDialogInitialFocusProps("[data-milestone-dialog] input[name=name]")}
        size="md"
        aria-label={isUpdate ? t("web.milestones.edit") : t("web.milestones.add")}
      >
        <form onSubmit={handleSubmit(onSubmit)}>
          <div className="space-y-5 p-5">
            <h3 className="text-18 font-medium text-secondary">
              {isUpdate ? t("web.milestones.edit") : t("web.milestones.add")}
            </h3>

            <div className="space-y-3">
              <div className="space-y-1">
                <Controller
                  control={control}
                  name="name"
                  rules={{
                    required: t("title_is_required"),
                    maxLength: {
                      value: 255,
                      message: t("title_should_be_less_than_255_characters"),
                    },
                  }}
                  render={({ field: { value, onChange } }) => (
                    <Field name="name" invalid={Boolean(errors?.name)}>
                      <InputGroup size="lg">
                        <Input
                          size="lg"
                          id="name"
                          name="name"
                          type="text"
                          value={value}
                          onChange={onChange}
                          placeholder={t("web.milestones.name_placeholder")}
                        />
                      </InputGroup>
                    </Field>
                  )}
                />
                {errors?.name?.message && <span className="text-11 text-danger-primary">{errors.name.message}</span>}
              </div>

              <div>
                <Controller
                  name="description"
                  control={control}
                  render={({ field: { value, onChange } }) => (
                    <Field name="description" invalid={Boolean(errors?.description)}>
                      <TextAreaGroup resize="none">
                        <TextArea
                          size="lg"
                          surface="field"
                          autoResize
                          maxRows={8}
                          id="description"
                          name="description"
                          value={value}
                          onChange={onChange}
                          placeholder={t("web.milestones.description_placeholder")}
                        />
                      </TextAreaGroup>
                    </Field>
                  )}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Controller
                  control={control}
                  name="target_date"
                  render={({ field: { value, onChange } }) => (
                    <DateSelect
                      variant="pill-md"
                      value={getDate(value) ?? null}
                      onChange={(date) => onChange(date ? renderFormattedPayloadDate(date) : null)}
                      placeholder={t("web.milestones.target_date")}
                      icon={<DueDateOutline />}
                      weekStartsOn={userProfile?.start_of_the_week}
                    />
                  )}
                />

                <Controller
                  control={control}
                  name="status"
                  render={({ field: { value, onChange } }) => (
                    <Select<string>
                      value={value}
                      items={STATUS_OPTIONS.map((s) => ({ value: s, label: statusLabel(s) }))}
                      onValueChange={(next) => {
                        if (next) onChange(next as TProjectMilestoneStatus);
                      }}
                    >
                      <SelectTrigger size="md" width="fit" aria-label={t("web.milestones.status")} />
                      <SelectContent sizing="anchor-fixed">
                        <SelectList>
                          {STATUS_OPTIONS.map((s) => (
                            <SelectItem key={s} value={s} label={statusLabel(s)} />
                          ))}
                        </SelectList>
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t-[0.5px] border-subtle px-5 py-4">
            <Button
              variant="secondary"
              size="md"
              stretch="auto"
              onClick={onClose}
              disabled={isSubmitting}
              label={t("cancel")}
            />
            <Button
              variant="primary"
              size="md"
              stretch="auto"
              type="submit"
              loading={isSubmitting}
              label={
                isUpdate
                  ? isSubmitting
                    ? t("updating")
                    : t("web.milestones.save")
                  : isSubmitting
                    ? t("creating")
                    : t("web.milestones.create")
              }
            />
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
});
