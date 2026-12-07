# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Python imports
import re
import time
import uuid

# Django imports
from django.conf import settings
from django.http import HttpResponseRedirect
from django.utils import timezone
from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from django.db.models import Q

# Third party imports
from rest_framework import status
from rest_framework.response import Response
from rest_framework.permissions import AllowAny
from rest_framework.exceptions import PermissionDenied, ValidationError

# Module imports
from ..base import BaseAPIView
from plane.db.models import FileAsset, Workspace, Project, User, WorkspaceMember, ProjectMember
from plane.settings.storage import S3Storage
from plane.app.permissions import allow_permission, ROLE
from plane.app.serializers import UserLiteSerializer
from plane.utils.cache import invalidate_cache_directly
from plane.utils.path_validator import sanitize_filename
from plane.bgtasks.storage_metadata_task import get_asset_object_metadata
from plane.throttles.asset import AssetRateThrottle


def reject_project_attachment(entity_type):
    """Project attachments must use the project endpoint's permission checks."""
    if entity_type == FileAsset.EntityTypeContext.PROJECT_ATTACHMENT:
        raise ValidationError({"error": "Project attachments require the project asset endpoint."})


class UserAssetsV2Endpoint(BaseAPIView):
    """This endpoint is used to upload user profile images."""

    def asset_delete(self, asset_id):
        asset = FileAsset.objects.filter(id=asset_id).first()
        if asset is None:
            return
        asset.is_deleted = True
        asset.deleted_at = timezone.now()
        asset.save(update_fields=["is_deleted", "deleted_at"])
        return

    def entity_asset_save(self, asset_id, entity_type, asset, request):
        # User Avatar
        if entity_type == FileAsset.EntityTypeContext.USER_AVATAR:
            user = User.objects.get(id=asset.user_id)
            user.avatar = ""
            # Delete the previous avatar
            if user.avatar_asset_id:
                self.asset_delete(user.avatar_asset_id)
            # Save the new avatar
            user.avatar_asset_id = asset_id
            user.save()
            invalidate_cache_directly(path="/api/users/me/", url_params=False, user=True, request=request)
            invalidate_cache_directly(
                path="/api/users/me/settings/",
                url_params=False,
                user=True,
                request=request,
            )
            return
        # User Cover
        if entity_type == FileAsset.EntityTypeContext.USER_COVER:
            user = User.objects.get(id=asset.user_id)
            user.cover_image = None
            # Delete the previous cover image
            if user.cover_image_asset_id:
                self.asset_delete(user.cover_image_asset_id)
            # Save the new cover image
            user.cover_image_asset_id = asset_id
            user.save()
            invalidate_cache_directly(path="/api/users/me/", url_params=False, user=True, request=request)
            invalidate_cache_directly(
                path="/api/users/me/settings/",
                url_params=False,
                user=True,
                request=request,
            )
            return
        return

    def entity_asset_delete(self, entity_type, asset, request):
        # User Avatar
        if entity_type == FileAsset.EntityTypeContext.USER_AVATAR:
            user = User.objects.get(id=asset.user_id)
            user.avatar_asset_id = None
            user.save()
            invalidate_cache_directly(path="/api/users/me/", url_params=False, user=True, request=request)
            invalidate_cache_directly(
                path="/api/users/me/settings/",
                url_params=False,
                user=True,
                request=request,
            )
            return
        # User Cover
        if entity_type == FileAsset.EntityTypeContext.USER_COVER:
            user = User.objects.get(id=asset.user_id)
            user.cover_image_asset_id = None
            user.save()
            invalidate_cache_directly(path="/api/users/me/", url_params=False, user=True, request=request)
            invalidate_cache_directly(
                path="/api/users/me/settings/",
                url_params=False,
                user=True,
                request=request,
            )
            return
        return

    def post(self, request):
        # get the asset key
        name = sanitize_filename(request.data.get("name")) or "unnamed"
        type = request.data.get("type", "image/jpeg")
        size = int(request.data.get("size", settings.FILE_SIZE_LIMIT))
        entity_type = request.data.get("entity_type", False)

        # Check if the file size is within the limit
        size_limit = min(size, settings.FILE_SIZE_LIMIT)

        #  Check if the entity type is allowed
        if not entity_type or entity_type not in ["USER_AVATAR", "USER_COVER"]:
            return Response(
                {"error": "Invalid entity type.", "status": False},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Check if the file type is allowed
        allowed_types = [
            "image/jpeg",
            "image/png",
            "image/webp",
            "image/jpg",
            "image/gif",
        ]
        if entity_type == FileAsset.EntityTypeContext.COMMENT_DESCRIPTION:
            allowed_types = [*allowed_types, "video/mp4", "video/webm", "video/quicktime", "video/ogg"]
        if type not in allowed_types:
            return Response(
                {
                    "error": (
                        "Invalid file type. Only JPEG, PNG, WebP, JPG, GIF, MP4, WebM, MOV and OGG files are allowed."
                        if entity_type == FileAsset.EntityTypeContext.COMMENT_DESCRIPTION
                        else "Invalid file type. Only JPEG, PNG, WebP, JPG and GIF files are allowed."
                    ),
                    "status": False,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        # asset key
        asset_key = f"{uuid.uuid4().hex}-{name}"

        # Create a File Asset
        asset = FileAsset.objects.create(
            attributes={"name": name, "type": type, "size": size_limit},
            asset=asset_key,
            size=size_limit,
            user=request.user,
            created_by=request.user,
            entity_type=entity_type,
        )

        # Get the presigned URL
        storage = S3Storage(request=request)
        # Generate a presigned URL to share an S3 object
        presigned_url = storage.generate_presigned_post(object_name=asset_key, file_type=type, file_size=size_limit)
        # Return the presigned URL
        return Response(
            {
                "upload_data": presigned_url,
                "asset_id": str(asset.id),
                "asset_url": asset.asset_url,
            },
            status=status.HTTP_200_OK,
        )

    def patch(self, request, asset_id):
        # get the asset id
        asset = FileAsset.objects.get(id=asset_id, user_id=request.user.id)
        reject_project_attachment(asset.entity_type)
        # get the storage metadata
        asset.is_uploaded = True
        # get the storage metadata
        if not asset.storage_metadata:
            get_asset_object_metadata.delay(asset_id=str(asset_id))
        # get the entity and save the asset id for the request field
        self.entity_asset_save(
            asset_id=asset_id,
            entity_type=asset.entity_type,
            asset=asset,
            request=request,
        )
        # update the attributes
        asset.attributes = request.data.get("attributes", asset.attributes)
        # save the asset
        asset.save(update_fields=["is_uploaded", "attributes"])
        return Response(status=status.HTTP_204_NO_CONTENT)

    def delete(self, request, asset_id):
        asset = FileAsset.objects.get(id=asset_id, user_id=request.user.id)
        reject_project_attachment(asset.entity_type)
        asset.is_deleted = True
        asset.deleted_at = timezone.now()
        # get the entity and save the asset id for the request field
        self.entity_asset_delete(entity_type=asset.entity_type, asset=asset, request=request)
        asset.save(update_fields=["is_deleted", "deleted_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class WorkspaceFileAssetEndpoint(BaseAPIView):
    """This endpoint is used to upload cover images/logos etc for workspace, projects and users."""

    def get_entity_id_field(self, entity_type, entity_id):
        # Workspace Logo
        if entity_type == FileAsset.EntityTypeContext.WORKSPACE_LOGO:
            return {"workspace_id": entity_id}

        # Project Cover
        if entity_type == FileAsset.EntityTypeContext.PROJECT_COVER:
            return {"project_id": entity_id}

        # User Avatar and Cover
        if entity_type in [
            FileAsset.EntityTypeContext.USER_AVATAR,
            FileAsset.EntityTypeContext.USER_COVER,
        ]:
            return {"user_id": entity_id}

        # Issue Attachment and Description
        if entity_type in [
            FileAsset.EntityTypeContext.ISSUE_ATTACHMENT,
            FileAsset.EntityTypeContext.ISSUE_DESCRIPTION,
        ]:
            return {"issue_id": entity_id}

        # Page Description
        if entity_type == FileAsset.EntityTypeContext.PAGE_DESCRIPTION:
            return {"page_id": entity_id}

        # Comment Description
        if entity_type == FileAsset.EntityTypeContext.COMMENT_DESCRIPTION:
            return {"comment_id": entity_id}
        return {}

    def asset_delete(self, asset_id):
        asset = FileAsset.objects.filter(id=asset_id).first()
        # Check if the asset exists
        if asset is None:
            return
        # Mark the asset as deleted
        asset.is_deleted = True
        asset.deleted_at = timezone.now()
        asset.save(update_fields=["is_deleted", "deleted_at"])
        return

    def entity_asset_save(self, asset_id, entity_type, asset, request):
        # Workspace Logo
        if entity_type == FileAsset.EntityTypeContext.WORKSPACE_LOGO:
            workspace = Workspace.objects.filter(id=asset.workspace_id).first()
            if workspace is None:
                return
            # Delete the previous logo
            if workspace.logo_asset_id:
                self.asset_delete(workspace.logo_asset_id)
            # Save the new logo
            workspace.logo = ""
            workspace.logo_asset_id = asset_id
            workspace.save()
            invalidate_cache_directly(path="/api/workspaces/", url_params=False, user=False, request=request)
            invalidate_cache_directly(
                path="/api/users/me/workspaces/",
                url_params=False,
                user=True,
                request=request,
            )
            invalidate_cache_directly(path="/api/instances/", url_params=False, user=False, request=request)
            return

        # Project Cover
        elif entity_type == FileAsset.EntityTypeContext.PROJECT_COVER:
            project = Project.objects.filter(id=asset.project_id).first()
            if project is None:
                return
            # Delete the previous cover image
            if project.cover_image_asset_id:
                self.asset_delete(project.cover_image_asset_id)
            # Save the new cover image
            project.cover_image = ""
            project.cover_image_asset_id = asset_id
            project.save()
            return
        else:
            return

    def entity_asset_delete(self, entity_type, asset, request):
        # Workspace Logo
        if entity_type == FileAsset.EntityTypeContext.WORKSPACE_LOGO:
            workspace = Workspace.objects.get(id=asset.workspace_id)
            if workspace is None:
                return
            workspace.logo_asset_id = None
            workspace.save()
            invalidate_cache_directly(path="/api/workspaces/", url_params=False, user=False, request=request)
            invalidate_cache_directly(
                path="/api/users/me/workspaces/",
                url_params=False,
                user=True,
                request=request,
            )
            invalidate_cache_directly(path="/api/instances/", url_params=False, user=False, request=request)
            return
        # Project Cover
        elif entity_type == FileAsset.EntityTypeContext.PROJECT_COVER:
            project = Project.objects.filter(id=asset.project_id).first()
            if project is None:
                return
            project.cover_image_asset_id = None
            project.save()
            return
        else:
            return

    def has_project_asset_access(self, request, asset):
        """Return whether the user may access a workspace-scoped asset.

        This endpoint is authorized at the WORKSPACE level, so a workspace
        member/guest could otherwise reach an asset that belongs to a project
        they are not a member of. For project-bound assets, require an active
        ProjectMember of the asset's project. Workspace-level entity types
        (WORKSPACE_LOGO, USER_AVATAR, USER_COVER) have project_id=None and are
        always allowed.
        """
        if asset.project_id is None:
            return True
        if (
            asset.entity_type == FileAsset.EntityTypeContext.PROJECT_COVER
            and WorkspaceMember.objects.filter(
                member=request.user,
                workspace_id=asset.workspace_id,
                role=ROLE.ADMIN.value,
                is_active=True,
            ).exists()
        ):
            return True
        # Scope the membership lookup to the asset's workspace as well as its
        # project, mirroring allow_permission's PROJECT branch. This prevents a
        # member of the same project in a different workspace from passing the
        # check should an asset row ever be inconsistent (asset.workspace_id !=
        # asset.project.workspace_id).
        return ProjectMember.objects.filter(
            member=request.user,
            workspace_id=asset.workspace_id,
            project_id=asset.project_id,
            is_active=True,
        ).exists()

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def post(self, request, slug):
        reject_project_attachment(request.data.get("entity_type"))
        name = sanitize_filename(request.data.get("name")) or "unnamed"
        type = request.data.get("type", "image/jpeg")
        size = int(request.data.get("size", settings.FILE_SIZE_LIMIT))
        entity_type = request.data.get("entity_type")
        entity_identifier = request.data.get("entity_identifier", False)

        # Check if the entity type is allowed
        if entity_type not in FileAsset.EntityTypeContext.values:
            return Response(
                {"error": "Invalid entity type.", "status": False},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # WORKSPACE_LOGO may only be uploaded by workspace admins
        if entity_type == FileAsset.EntityTypeContext.WORKSPACE_LOGO:
            workspace_member = WorkspaceMember.objects.filter(
                workspace__slug=slug, member=request.user, is_active=True
            ).first()
            if not workspace_member or workspace_member.role != ROLE.ADMIN.value:
                return Response(
                    {"error": "Only workspace admins can upload a workspace logo."},
                    status=status.HTTP_403_FORBIDDEN,
                )

        # Check if the file type is allowed
        allowed_types = [
            "image/jpeg",
            "image/png",
            "image/webp",
            "image/jpg",
            "image/gif",
        ]
        if entity_type == FileAsset.EntityTypeContext.COMMENT_DESCRIPTION:
            allowed_types = [*allowed_types, "video/mp4", "video/webm", "video/quicktime", "video/ogg"]
        if type not in allowed_types:
            return Response(
                {
                    "error": (
                        "Invalid file type. Only JPEG, PNG, WebP, JPG, GIF, MP4, WebM, MOV and OGG files are allowed."
                        if entity_type == FileAsset.EntityTypeContext.COMMENT_DESCRIPTION
                        else "Invalid file type. Only JPEG, PNG, WebP, JPG and GIF files are allowed."
                    ),
                    "status": False,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Get the size limit
        size_limit = min(settings.FILE_SIZE_LIMIT, size)

        # Get the workspace
        workspace = Workspace.objects.get(slug=slug)

        # asset key
        asset_key = f"{workspace.id}/{uuid.uuid4().hex}-{name}"

        # Create a File Asset
        asset = FileAsset.objects.create(
            attributes={"name": name, "type": type, "size": size_limit},
            asset=asset_key,
            size=size_limit,
            workspace=workspace,
            created_by=request.user,
            entity_type=entity_type,
            **self.get_entity_id_field(entity_type=entity_type, entity_id=entity_identifier),
        )

        # Get the presigned URL
        storage = S3Storage(request=request)
        # Generate a presigned URL to share an S3 object
        presigned_url = storage.generate_presigned_post(object_name=asset_key, file_type=type, file_size=size_limit)
        # Return the presigned URL
        return Response(
            {
                "upload_data": presigned_url,
                "asset_id": str(asset.id),
                "asset_url": asset.asset_url,
            },
            status=status.HTTP_200_OK,
        )

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def patch(self, request, slug, asset_id):
        # get the asset id
        asset = FileAsset.objects.get(id=asset_id, workspace__slug=slug)
        reject_project_attachment(asset.entity_type)
        # enforce project-level access for project-bound assets
        if not self.has_project_asset_access(request, asset):
            return Response(
                {"error": "You don't have access to this asset."},
                status=status.HTTP_403_FORBIDDEN,
            )
        # get the storage metadata
        asset.is_uploaded = True
        # get the storage metadata
        if not asset.storage_metadata:
            get_asset_object_metadata.delay(asset_id=str(asset_id))
        # get the entity and save the asset id for the request field
        self.entity_asset_save(
            asset_id=asset_id,
            entity_type=asset.entity_type,
            asset=asset,
            request=request,
        )
        # update the attributes
        asset.attributes = request.data.get("attributes", asset.attributes)
        # save the asset
        asset.save(update_fields=["is_uploaded", "attributes"])
        return Response(status=status.HTTP_204_NO_CONTENT)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def delete(self, request, slug, asset_id):
        asset = FileAsset.objects.get(id=asset_id, workspace__slug=slug)
        reject_project_attachment(asset.entity_type)
        # enforce project-level access for project-bound assets
        if not self.has_project_asset_access(request, asset):
            return Response(
                {"error": "You don't have access to this asset."},
                status=status.HTTP_403_FORBIDDEN,
            )
        asset.is_deleted = True
        asset.deleted_at = timezone.now()
        # get the entity and save the asset id for the request field
        self.entity_asset_delete(entity_type=asset.entity_type, asset=asset, request=request)
        asset.save(update_fields=["is_deleted", "deleted_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug, asset_id):
        # get the asset id
        asset = FileAsset.objects.get(id=asset_id, workspace__slug=slug)
        reject_project_attachment(asset.entity_type)
        # enforce project-level access for project-bound assets
        if not self.has_project_asset_access(request, asset):
            return Response(
                {"error": "You don't have access to this asset."},
                status=status.HTTP_403_FORBIDDEN,
            )

        # Check if the asset is uploaded
        if not asset.is_uploaded:
            return Response(
                {"error": "The requested asset could not be found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        # Get the presigned URL
        storage = S3Storage(request=request)
        disposition = (
            "inline" if asset.attributes.get("type") in {"video/mp4", "video/webm", "video/ogg"} else "attachment"
        )
        # Generate a presigned URL to share an S3 object
        signed_url = storage.generate_presigned_url(
            object_name=asset.asset.name,
            disposition=disposition,
            filename=asset.attributes.get("name"),
            response_cache_control="private, max-age=31536000, immutable",
        )
        # Redirect to the signed URL (asset UUID is immutable; private prevents shared proxy caching)
        response = HttpResponseRedirect(signed_url)
        response["Cache-Control"] = "private, max-age=600"
        return response


class StaticFileAssetEndpoint(BaseAPIView):
    """This endpoint is used to get the signed URL for a static asset."""

    permission_classes = [AllowAny]

    def get(self, request, asset_id):
        from django.core.cache import cache

        host = request.get_host() if request else ""
        scheme = request.scheme if request else "http"
        cache_key = f"static_asset_redirect_v2:{asset_id}:{scheme}:{host}"
        now = time.time()
        cached = None if settings.DEBUG else cache.get(cache_key)
        if cached is not None:
            signed_url, expires_at = cached
            remaining = int(expires_at - now)
            if remaining >= 60:
                response = HttpResponseRedirect(signed_url)
                response["Cache-Control"] = f"public, max-age={remaining}"
                return response

        # get the asset id
        asset = FileAsset.objects.get(id=asset_id)

        # Check if the asset is uploaded
        if not asset.is_uploaded:
            return Response(
                {"error": "The requested asset could not be found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        # Check if the entity type is allowed
        if asset.entity_type not in [
            FileAsset.EntityTypeContext.USER_AVATAR,
            FileAsset.EntityTypeContext.USER_COVER,
            FileAsset.EntityTypeContext.WORKSPACE_LOGO,
            FileAsset.EntityTypeContext.PROJECT_COVER,
        ]:
            return Response(
                {"error": "Invalid entity type.", "status": False},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Get the presigned URL.
        # Force attachment disposition for script-capable MIME types to prevent
        # same-origin XSS when assets are served on the application's origin.
        storage = S3Storage(request=request)
        asset_mime_type = (asset.attributes.get("type") or "").split(";")[0].strip().lower()
        disposition = "attachment" if asset_mime_type in settings.SCRIPT_CAPABLE_MIME_TYPES else "inline"
        # Use a deterministic filename and cache headers so browser & CDN can cache static assets cleanly.
        filename = asset.attributes.get("name") or str(asset_id)
        signed_url = storage.generate_presigned_url(
            object_name=asset.asset.name,
            disposition=disposition,
            filename=filename,
            response_cache_control="public, max-age=31536000, immutable",
        )
        ttl = min(max(storage.signed_url_expiration - 300, 60), 3600)
        expires_at = now + ttl
        if signed_url and not settings.DEBUG:
            cache.set(cache_key, (signed_url, expires_at), timeout=ttl)
        response = HttpResponseRedirect(signed_url)
        response["Cache-Control"] = f"public, max-age={ttl}"
        return response


class AssetRestoreEndpoint(BaseAPIView):
    """Endpoint to restore a deleted assets."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def post(self, request, slug, asset_id):
        asset = FileAsset.all_objects.get(id=asset_id, workspace__slug=slug)
        reject_project_attachment(asset.entity_type)
        asset.is_deleted = False
        asset.deleted_at = None
        asset.save(update_fields=["is_deleted", "deleted_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class ProjectAssetEndpoint(BaseAPIView):
    """Signed project asset uploads and authorized project attachment downloads."""

    def attachment_project(self, request, slug, project_id, *, write=False):
        projects = Project.objects.select_for_update(of=("self",)) if write else Project.objects
        project = get_object_or_404(projects, id=project_id, workspace__slug=slug, workspace__deleted_at__isnull=True)
        workspace_member = WorkspaceMember.objects.filter(
            workspace_id=project.workspace_id, member=request.user, member__is_active=True, is_active=True
        ).first()
        project_member = ProjectMember.objects.filter(
            workspace_id=project.workspace_id, project=project, member=request.user, is_active=True
        ).first()
        if (
            not workspace_member
            or not project_member
            or project_member.role not in [ROLE.ADMIN.value, ROLE.MEMBER.value, ROLE.GUEST.value]
        ):
            raise PermissionDenied("You don't have access to this project.")
        if write and project.archived_at:
            raise PermissionDenied("Archived projects are read-only.")
        is_admin = workspace_member.role == ROLE.ADMIN.value or project_member.role == ROLE.ADMIN.value
        return project, project_member, is_admin

    def attachment_upload_permission(self, member, is_admin):
        if not is_admin and member.role != ROLE.MEMBER.value:
            raise PermissionDenied("Only project admins and members can upload attachments.")

    def attachment_metadata(self, data):
        size = data.get("size")
        if isinstance(size, bool) or not isinstance(size, int) or not 0 < size <= settings.FILE_SIZE_LIMIT:
            raise ValidationError({"size": "File size must be a positive integer within the upload limit."})
        raw_name = data.get("name")
        name = sanitize_filename(raw_name)
        if not name or len(name) > 255 or any(ord(char) < 32 or ord(char) == 127 for char in raw_name):
            raise ValidationError({"name": "A valid filename of at most 255 characters is required."})
        mime_type = data.get("type")
        # Accept documents and arbitrary binary attachments, but require a real MIME type.
        if (
            not isinstance(mime_type, str)
            or not re.fullmatch(r"[A-Za-z0-9!#$&^_.+\-]+/[A-Za-z0-9!#$&^_.+\-]+", mime_type)
            or len(mime_type) > 255
        ):
            raise ValidationError({"type": "A valid MIME type is required."})
        return {"name": name, "size": size, "type": mime_type.lower()}

    @transaction.atomic
    def create_attachment(self, request, slug, project_id):
        project, member, is_admin = self.attachment_project(request, slug, project_id, write=True)
        self.attachment_upload_permission(member, is_admin)
        if str(request.data.get("entity_identifier")) != str(project.id):
            raise ValidationError({"entity_identifier": "The attachment must belong to the requested project."})
        attributes = self.attachment_metadata(request.data)
        asset_key = f"{project.workspace_id}/{uuid.uuid4().hex}-{attributes['name']}"
        storage = S3Storage(request=request)
        upload_data = storage.generate_presigned_post(
            object_name=asset_key, file_type=attributes["type"], file_size=attributes["size"]
        )
        if not upload_data:
            return Response({"error": "Unable to prepare the upload."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        asset = FileAsset.objects.create(
            attributes=attributes,
            asset=asset_key,
            size=attributes["size"],
            workspace_id=project.workspace_id,
            project=project,
            entity_type=FileAsset.EntityTypeContext.PROJECT_ATTACHMENT,
            entity_identifier=str(project.id),
            created_by=request.user,
        )
        return Response({"upload_data": upload_data, "asset_id": str(asset.id), "asset_url": asset.asset_url})

    @transaction.atomic
    def complete_attachment(self, request, slug, project_id, pk):
        from plane.app.views.project.overview import record_project_activity

        project, member, is_admin = self.attachment_project(request, slug, project_id, write=True)
        self.attachment_upload_permission(member, is_admin)
        asset = get_object_or_404(
            FileAsset.objects.select_for_update(),
            id=pk,
            workspace_id=project.workspace_id,
            project=project,
            entity_type=FileAsset.EntityTypeContext.PROJECT_ATTACHMENT,
            entity_identifier=str(project.id),
            is_deleted=False,
        )
        if asset.created_by_id != request.user.id and not is_admin:
            raise PermissionDenied("Only the uploader or an admin can complete this upload.")
        # Completion cannot replace the signed metadata or change the attachment's scope.
        if request.data:
            raise ValidationError({"error": "Upload completion does not accept metadata changes."})
        if asset.is_uploaded:
            return Response(status=status.HTTP_204_NO_CONTENT)
        metadata = S3Storage().get_object_metadata(object_name=asset.asset.name)
        if not metadata:
            raise ValidationError({"error": "The uploaded object could not be found."})
        actual_size = metadata.get("ContentLength")
        actual_type = metadata.get("ContentType")
        if (
            isinstance(actual_size, bool)
            or not isinstance(actual_size, int)
            or not 0 < actual_size <= settings.FILE_SIZE_LIMIT
            or actual_size != asset.attributes.get("size")
            or not isinstance(actual_type, str)
            or actual_type.lower() != asset.attributes.get("type")
        ):
            raise ValidationError({"error": "The uploaded object does not match the signed file metadata."})
        asset.is_uploaded = True
        asset.storage_metadata = metadata
        asset.save(update_fields=["is_uploaded", "storage_metadata"])
        record_project_activity(
            project,
            request.user,
            "added",
            "attachment",
            new_value={"id": str(asset.id), "name": asset.attributes["name"]},
        )
        return Response(status=status.HTTP_204_NO_CONTENT)

    @transaction.atomic
    def delete_attachment(self, request, slug, project_id, pk):
        from plane.app.views.project.overview import record_project_activity

        project, _member, is_admin = self.attachment_project(request, slug, project_id, write=True)
        asset = get_object_or_404(
            FileAsset.objects.select_for_update(),
            id=pk,
            workspace_id=project.workspace_id,
            project=project,
            entity_type=FileAsset.EntityTypeContext.PROJECT_ATTACHMENT,
            entity_identifier=str(project.id),
            is_deleted=False,
        )
        if asset.created_by_id != request.user.id and not is_admin:
            raise PermissionDenied("Only the uploader or an admin can delete this attachment.")
        asset.is_deleted = True
        asset.deleted_at = timezone.now()
        asset.save(update_fields=["is_deleted", "deleted_at"])
        record_project_activity(
            project,
            request.user,
            "deleted",
            "attachment",
            old_value={"id": str(asset.id), "name": asset.attributes["name"]},
        )
        return Response(status=status.HTTP_204_NO_CONTENT)

    def get_entity_id_field(self, entity_type, entity_id):
        if entity_type == FileAsset.EntityTypeContext.WORKSPACE_LOGO:
            return {"workspace_id": entity_id}

        if entity_type == FileAsset.EntityTypeContext.PROJECT_COVER:
            return {"project_id": entity_id}

        if entity_type in [
            FileAsset.EntityTypeContext.USER_AVATAR,
            FileAsset.EntityTypeContext.USER_COVER,
        ]:
            return {"user_id": entity_id}

        if entity_type in [
            FileAsset.EntityTypeContext.ISSUE_ATTACHMENT,
            FileAsset.EntityTypeContext.ISSUE_DESCRIPTION,
        ]:
            return {"issue_id": entity_id}

        if entity_type == FileAsset.EntityTypeContext.PAGE_DESCRIPTION:
            return {"page_id": entity_id}

        if entity_type == FileAsset.EntityTypeContext.COMMENT_DESCRIPTION:
            return {"comment_id": entity_id}

        if entity_type == FileAsset.EntityTypeContext.DRAFT_ISSUE_DESCRIPTION:
            return {"draft_issue_id": entity_id}
        return {}

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def post(self, request, slug, project_id):
        if request.data.get("entity_type") == FileAsset.EntityTypeContext.PROJECT_ATTACHMENT:
            return self.create_attachment(request, slug, project_id)
        name = sanitize_filename(request.data.get("name")) or "unnamed"
        type = request.data.get("type", "image/jpeg")
        size = int(request.data.get("size", settings.FILE_SIZE_LIMIT))
        entity_type = request.data.get("entity_type", "")
        entity_identifier = request.data.get("entity_identifier")

        # Check if the entity type is allowed
        if entity_type not in FileAsset.EntityTypeContext.values:
            return Response(
                {"error": "Invalid entity type.", "status": False},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Check if the file type is allowed
        allowed_types = [
            "image/jpeg",
            "image/png",
            "image/webp",
            "image/jpg",
            "image/gif",
        ]
        if entity_type == FileAsset.EntityTypeContext.COMMENT_DESCRIPTION:
            allowed_types = [*allowed_types, "video/mp4", "video/webm", "video/quicktime", "video/ogg"]
        if type not in allowed_types:
            return Response(
                {
                    "error": (
                        "Invalid file type. Only JPEG, PNG, WebP, JPG, GIF, MP4, WebM, MOV and OGG files are allowed."
                        if entity_type == FileAsset.EntityTypeContext.COMMENT_DESCRIPTION
                        else "Invalid file type. Only JPEG, PNG, WebP, JPG and GIF files are allowed."
                    ),
                    "status": False,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Get the size limit
        size_limit = min(settings.FILE_SIZE_LIMIT, size)

        # Get the workspace
        workspace = Workspace.objects.get(slug=slug)

        # asset key
        asset_key = f"{workspace.id}/{uuid.uuid4().hex}-{name}"

        # Create a File Asset
        asset = FileAsset.objects.create(
            attributes={"name": name, "type": type, "size": size_limit},
            asset=asset_key,
            size=size_limit,
            workspace=workspace,
            created_by=request.user,
            entity_type=entity_type,
            project_id=project_id,
            **self.get_entity_id_field(entity_type, entity_identifier),
        )

        # Get the presigned URL
        storage = S3Storage(request=request)
        # Generate a presigned URL to share an S3 object
        presigned_url = storage.generate_presigned_post(object_name=asset_key, file_type=type, file_size=size_limit)
        # Return the presigned URL
        return Response(
            {
                "upload_data": presigned_url,
                "asset_id": str(asset.id),
                "asset_url": asset.asset_url,
            },
            status=status.HTTP_200_OK,
        )

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def patch(self, request, slug, project_id, pk):
        # get the asset id
        asset = get_object_or_404(FileAsset.objects, id=pk, workspace__slug=slug, project_id=project_id)
        if asset.entity_type == FileAsset.EntityTypeContext.PROJECT_ATTACHMENT:
            return self.complete_attachment(request, slug, project_id, pk)
        # get the storage metadata
        asset.is_uploaded = True
        # get the storage metadata
        if not asset.storage_metadata:
            get_asset_object_metadata.delay(asset_id=str(pk))

        # update the attributes
        asset.attributes = request.data.get("attributes", asset.attributes)
        # save the asset
        asset.save(update_fields=["is_uploaded", "attributes"])
        return Response(status=status.HTTP_204_NO_CONTENT)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def delete(self, request, slug, project_id, pk):
        # Get the asset
        asset = get_object_or_404(FileAsset.objects, id=pk, workspace__slug=slug, project_id=project_id)
        if asset.entity_type == FileAsset.EntityTypeContext.PROJECT_ATTACHMENT:
            return self.delete_attachment(request, slug, project_id, pk)
        # Check deleted assets
        asset.is_deleted = True
        asset.deleted_at = timezone.now()
        # Save the asset
        asset.save(update_fields=["is_deleted", "deleted_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def get(self, request, slug, project_id, pk=None):
        if pk is None:
            project, _member, _is_admin = self.attachment_project(request, slug, project_id)
            assets = (
                FileAsset.objects.filter(
                    workspace_id=project.workspace_id,
                    project=project,
                    entity_type=FileAsset.EntityTypeContext.PROJECT_ATTACHMENT,
                    entity_identifier=str(project.id),
                    is_uploaded=True,
                    is_deleted=False,
                )
                .select_related("workspace", "created_by__avatar_asset")
                .order_by("-created_at", "-id")
            )
            return Response(
                [
                    {
                        "id": str(asset.id),
                        "attributes": {key: asset.attributes.get(key) for key in ("name", "size", "type")},
                        "asset_url": asset.asset_url,
                        "created_at": asset.created_at,
                        "created_by": str(asset.created_by_id) if asset.created_by_id else None,
                        "created_by_detail": UserLiteSerializer(asset.created_by).data if asset.created_by_id else None,
                    }
                    for asset in assets
                ]
            )
        asset = get_object_or_404(FileAsset.objects, workspace__slug=slug, project_id=project_id, pk=pk)
        if asset.entity_type == FileAsset.EntityTypeContext.PROJECT_ATTACHMENT:
            project, _member, _is_admin = self.attachment_project(request, slug, project_id)
            if asset.is_deleted or asset.entity_identifier != str(project.id):
                return Response({"error": "Asset not found."}, status=status.HTTP_404_NOT_FOUND)

        # Check if the asset is uploaded
        if not asset.is_uploaded:
            return Response(
                {"error": "The requested asset could not be found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        # Get the presigned URL
        storage = S3Storage(request=request)
        disposition = (
            "inline" if asset.attributes.get("type") in {"video/mp4", "video/webm", "video/ogg"} else "attachment"
        )
        # Generate a presigned URL to share an S3 object
        signed_url = storage.generate_presigned_url(
            object_name=asset.asset.name,
            disposition=disposition,
            filename=asset.attributes.get("name"),
            response_cache_control="private, max-age=31536000, immutable",
        )
        # Redirect to the signed URL
        response = HttpResponseRedirect(signed_url)
        response["Cache-Control"] = "private, max-age=600"
        return response


class ProjectBulkAssetEndpoint(BaseAPIView):
    def save_project_cover(self, asset, project_id):
        project = Project.objects.get(id=project_id)
        project.cover_image_asset_id = asset.id
        project.save()

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def post(self, request, slug, project_id, entity_id):
        asset_ids = request.data.get("asset_ids", [])

        # Check if the asset ids are provided
        if not asset_ids:
            return Response({"error": "No asset ids provided."}, status=status.HTTP_400_BAD_REQUEST)

        if FileAsset.objects.filter(
            id__in=asset_ids, workspace__slug=slug, entity_type=FileAsset.EntityTypeContext.PROJECT_ATTACHMENT
        ).exists():
            reject_project_attachment(FileAsset.EntityTypeContext.PROJECT_ATTACHMENT)

        # Scope to the requester's own uploads in this workspace, limited to assets that are
        # either unassociated or already in this project. This endpoint *associates*
        # freshly-uploaded assets, which are not yet project-scoped (e.g. a cover uploaded
        # during project creation has project_id=NULL until this call sets it) — so the
        # earlier project_id=project_id filter 404'd that flow. created_by + the
        # unassociated-or-same-project bound prevent cross-project/user IDOR (a caller can
        # only touch their own uploads, cannot move an asset in from another project, and
        # @allow_permission already scopes them to this project).
        assets = FileAsset.objects.filter(
            id__in=asset_ids,
            workspace__slug=slug,
            created_by=request.user,
        ).filter(Q(project_id=project_id) | Q(project_id__isnull=True))

        # Get the first asset
        asset = assets.first()

        if not asset:
            return Response(
                {"error": "The requested asset could not be found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        # Check if the asset is uploaded
        if asset.entity_type == FileAsset.EntityTypeContext.PROJECT_COVER:
            assets.update(project_id=project_id)
            [self.save_project_cover(asset, project_id) for asset in assets]

        if asset.entity_type == FileAsset.EntityTypeContext.ISSUE_DESCRIPTION:
            # For some cases, the bulk api is called after the issue is deleted creating
            # an integrity error
            try:
                assets.update(issue_id=entity_id, project_id=project_id)
            except IntegrityError:
                pass

        if asset.entity_type == FileAsset.EntityTypeContext.COMMENT_DESCRIPTION:
            # For some cases, the bulk api is called after the comment is deleted
            # creating an integrity error
            try:
                assets.update(comment_id=entity_id)
            except IntegrityError:
                pass

        if asset.entity_type == FileAsset.EntityTypeContext.PAGE_DESCRIPTION:
            assets.update(page_id=entity_id)

        if asset.entity_type == FileAsset.EntityTypeContext.DRAFT_ISSUE_DESCRIPTION:
            # For some cases, the bulk api is called after the draft issue is deleted
            # creating an integrity error
            try:
                assets.update(draft_issue_id=entity_id)
            except IntegrityError:
                pass

        return Response(status=status.HTTP_204_NO_CONTENT)


class AssetCheckEndpoint(BaseAPIView):
    """Endpoint to check if an asset exists."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug, asset_id):
        asset = (
            FileAsset.all_objects.filter(id=asset_id, workspace__slug=slug, deleted_at__isnull=True)
            .exclude(entity_type=FileAsset.EntityTypeContext.PROJECT_ATTACHMENT)
            .exists()
        )
        return Response({"exists": asset}, status=status.HTTP_200_OK)


class DuplicateAssetEndpoint(BaseAPIView):
    throttle_classes = [AssetRateThrottle]

    def get_entity_id_field(self, entity_type, entity_id):
        # Workspace Logo
        if entity_type == FileAsset.EntityTypeContext.WORKSPACE_LOGO:
            return {"workspace_id": entity_id}

        # Project Cover
        if entity_type == FileAsset.EntityTypeContext.PROJECT_COVER:
            return {"project_id": entity_id}

        # User Avatar and Cover
        if entity_type in [
            FileAsset.EntityTypeContext.USER_AVATAR,
            FileAsset.EntityTypeContext.USER_COVER,
        ]:
            return {"user_id": entity_id}

        # Issue Attachment and Description
        if entity_type in [
            FileAsset.EntityTypeContext.ISSUE_ATTACHMENT,
            FileAsset.EntityTypeContext.ISSUE_DESCRIPTION,
        ]:
            return {"issue_id": entity_id}

        # Page Description
        if entity_type == FileAsset.EntityTypeContext.PAGE_DESCRIPTION:
            return {"page_id": entity_id}

        # Comment Description
        if entity_type == FileAsset.EntityTypeContext.COMMENT_DESCRIPTION:
            return {"comment_id": entity_id}

        return {}

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def post(self, request, slug, asset_id):
        project_id = request.data.get("project_id", None)
        entity_id = request.data.get("entity_id", None)
        entity_type = request.data.get("entity_type", None)

        reject_project_attachment(entity_type)
        if not entity_type or entity_type not in FileAsset.EntityTypeContext.values:
            return Response(
                {"error": "Invalid entity type or entity id"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        workspace = Workspace.objects.get(slug=slug)
        if project_id:
            # check if project exists in the workspace
            if not Project.objects.filter(id=project_id, workspace=workspace).exists():
                return Response({"error": "Project not found"}, status=status.HTTP_404_NOT_FOUND)

        storage = S3Storage(request=request)
        # Restrict the source asset to the same destination workspace to prevent cross-workspace asset copying
        original_asset = FileAsset.objects.filter(
            id=asset_id,
            is_uploaded=True,
            workspace=workspace,
        ).first()

        if not original_asset:
            return Response({"error": "Asset not found"}, status=status.HTTP_404_NOT_FOUND)

        reject_project_attachment(original_asset.entity_type)
        sanitized_name = sanitize_filename(original_asset.attributes.get("name")) or "unnamed"
        destination_key = f"{workspace.id}/{uuid.uuid4().hex}-{sanitized_name}"
        duplicated_asset = FileAsset.objects.create(
            attributes={
                "name": original_asset.attributes.get("name"),
                "type": original_asset.attributes.get("type"),
                "size": original_asset.attributes.get("size"),
            },
            asset=destination_key,
            size=original_asset.size,
            workspace=workspace,
            created_by_id=request.user.id,
            entity_type=entity_type,
            project_id=project_id if project_id else None,
            storage_metadata=original_asset.storage_metadata,
            **self.get_entity_id_field(entity_type=entity_type, entity_id=entity_id),
        )
        storage.copy_object(original_asset.asset, destination_key)
        # Update the is_uploaded field for all newly created assets
        FileAsset.objects.filter(id=duplicated_asset.id).update(is_uploaded=True)

        return Response({"asset_id": str(duplicated_asset.id)}, status=status.HTTP_200_OK)


class WorkspaceAssetDownloadEndpoint(BaseAPIView):
    """Endpoint to generate a download link for an asset with content-disposition=attachment."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug, asset_id):
        try:
            asset = FileAsset.objects.get(
                id=asset_id,
                workspace__slug=slug,
                is_uploaded=True,
            )
            reject_project_attachment(asset.entity_type)
        except FileAsset.DoesNotExist:
            return Response(
                {"error": "The requested asset could not be found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        storage = S3Storage(request=request)
        signed_url = storage.generate_presigned_url(
            object_name=asset.asset.name,
            disposition="attachment",
            filename=asset.attributes.get("name", uuid.uuid4().hex),
        )

        return HttpResponseRedirect(signed_url)


class ProjectAssetDownloadEndpoint(BaseAPIView):
    """Endpoint to generate a download link for an asset with content-disposition=attachment."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="PROJECT")
    def get(self, request, slug, project_id, asset_id):
        try:
            asset = FileAsset.objects.get(
                id=asset_id,
                workspace__slug=slug,
                project_id=project_id,
                is_uploaded=True,
            )
            reject_project_attachment(asset.entity_type)
        except FileAsset.DoesNotExist:
            return Response(
                {"error": "The requested asset could not be found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        storage = S3Storage(request=request)
        signed_url = storage.generate_presigned_url(
            object_name=asset.asset.name,
            disposition="attachment",
            filename=asset.attributes.get("name", uuid.uuid4().hex),
        )

        return HttpResponseRedirect(signed_url)
