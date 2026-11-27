"""Research runs on Modal (round 2, ml/research/v2-models/PLAN.md phase 2). Its own app: `bandpass-jobs` is the night's,
and a deploy there kills a running night. Nothing here is deployed: every run is `modal run`. From the repo root:

    uvx modal run ml/research/v2-models/train/app.py::check    the research key: reads releases, refused a write and the archive
"""
import modal

app = modal.App("bandpass-research")
image = modal.Image.debian_slim(python_version="3.12").pip_install("boto3")
# Object read on the releases' bucket and nothing else (022's impl-spec, the keys' table). Values only ever typed by the owner.
key = modal.Secret.from_name("bandpass-releases-read", required_keys=["BANDPASS_R2_ENDPOINT", "BANDPASS_RELEASES_ID", "BANDPASS_RELEASES_PASS"])
RELEASES = "bandpass-releases"


def bucket():
    import os
    import boto3
    return boto3.client("s3", endpoint_url=os.environ["BANDPASS_R2_ENDPOINT"], aws_access_key_id=os.environ["BANDPASS_RELEASES_ID"],
                        aws_secret_access_key=os.environ["BANDPASS_RELEASES_PASS"], region_name="auto")


@app.function(image=image, secrets=[key], timeout=120)
def check() -> dict:
    """What the key can do, proven both ways: the newest release's manifest is read, and a write and another bucket are refused.
    The delete names a key that does not exist, so a key wrongly given write changes nothing."""
    import json
    from botocore.exceptions import ClientError
    s3 = bucket()

    def refused(call):
        try: call()
        except ClientError as e: return e.response["Error"]["Code"]
        return None

    found = s3.list_objects_v2(Bucket=RELEASES, Delimiter="/").get("CommonPrefixes", [])
    versions = sorted((p["Prefix"].rstrip("/") for p in found if p["Prefix"][1:-1].isdigit()), key=lambda v: int(v[1:]))
    out = {"releases": versions, "write": refused(lambda: s3.delete_object(Bucket=RELEASES, Key="research-key-check-absent")),
           "archive": refused(lambda: s3.list_objects_v2(Bucket="bandpass-archive", MaxKeys=1))}
    if versions:
        m = json.loads(s3.get_object(Bucket=RELEASES, Key=f"{versions[-1]}/manifest.json")["Body"].read())
        st = m.get("stats", {})
        out["newest"] = {k: m.get(k) for k in ("version", "built_at", "max_response_id")} | {k: st.get(k) for k in ("fans_with_page", "fan_album_edges", "albums")}
    print(json.dumps(out, indent=1))
    assert versions and out["write"] and out["archive"], "the key must read releases and be refused a write and the archive"
    return out
