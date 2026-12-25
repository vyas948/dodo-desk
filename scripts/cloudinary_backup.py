"""Copy every Cloudinary file into Cloudflare R2 (incremental, never deletes).

Env: CLOUDINARY_URL, R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET
"""
import os
import sys
import urllib.error
import urllib.request

import boto3
import cloudinary
import cloudinary.api
import cloudinary.utils
from botocore.exceptions import ClientError

PREFIX = "cloudinary"
# Only back up this product's files (DodoDesk uses the "dodesk" folder)
PRODUCT = os.environ.get("CLOUDINARY_PRODUCT_PREFIX", "dodesk").strip("/")
s3 = boto3.client(
    "s3",
    endpoint_url=f"https://{os.environ['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
    aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
    aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
    region_name="auto",
)
BUCKET = os.environ["R2_BUCKET"]
cloudinary.config(secure=True)  # reads CLOUDINARY_URL


def existing_size(key):
    try:
        return s3.head_object(Bucket=BUCKET, Key=key)["ContentLength"]
    except ClientError:
        return None


copied = skipped = failed = other = total_bytes = 0
for rtype in ("image", "raw", "video"):
    for dtype in ("authenticated", "upload"):
        cursor = None
        while True:
            res = cloudinary.api.resources(
                resource_type=rtype, type=dtype, max_results=500, next_cursor=cursor
            )
            for r in res.get("resources", []):
                pid, fmt = r["public_id"], r.get("format")
                folder = r.get("asset_folder") or ""
                if not (pid.startswith(PRODUCT + "/") or folder == PRODUCT
                        or folder.startswith(PRODUCT + "/")):
                    other += 1
                    continue
                name = f"{pid}.{fmt}" if (fmt and rtype != "raw") else pid
                key = f"{PREFIX}/{rtype}/{dtype}/{name}"
                if existing_size(key) == r.get("bytes"):
                    skipped += 1
                    continue
                try:
                    kwargs = dict(resource_type=rtype, type=dtype, secure=True)
                    if dtype == "authenticated":
                        kwargs["sign_url"] = True
                    if fmt and rtype != "raw":
                        kwargs["format"] = fmt
                    url, _ = cloudinary.utils.cloudinary_url(pid, **kwargs)
                    try:
                        with urllib.request.urlopen(url, timeout=120) as resp:
                            data = resp.read()
                    except urllib.error.HTTPError as he:
                        if he.code not in (401, 403):
                            raise
                        # Delivery blocked (e.g. PDFs on a free plan): use the
                        # signed Admin API download endpoint instead.
                        url = cloudinary.utils.private_download_url(
                            pid, fmt or "", resource_type=rtype, type=dtype
                        )
                        with urllib.request.urlopen(url, timeout=120) as resp:
                            data = resp.read()
                    s3.put_object(Bucket=BUCKET, Key=key, Body=data)
                    copied += 1
                    total_bytes += len(data)
                except Exception as e:  # keep going, report at the end
                    failed += 1
                    print(f"FAILED {key}: {e}", file=sys.stderr)
            cursor = res.get("next_cursor")
            if not cursor:
                break

print(f"Done. product={PRODUCT} copied={copied} skipped={skipped} "
      f"other_products_ignored={other} failed={failed} bytes={total_bytes}")
if failed:
    sys.exit(1)
