"""Where the data lake is kept: a folder on this computer, or a private Cloudflare R2 bucket.

Both hold the same files under the same names, so the rest of the pipeline doesn't need to know which one is used.
Your own map (MY_MAP=1) always uses the folder, so a real site never leaves the computer.
"""
import os
import shutil
from concurrent.futures import ThreadPoolExecutor

from .config import LAKE, MY_MAP, Offline, Stop

NAMES = ["R2_BUCKET", "R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"]


class Folder:
    place = "this computer"

    def names(self, prefix):
        return {p.relative_to(LAKE).as_posix() for p in (LAKE / prefix).rglob("*.parquet")}

    def put(self, files):
        for name, path in files.items():
            target = LAKE / name
            target.parent.mkdir(parents=True, exist_ok=True)
            part = target.with_suffix(".part")  # copy, then swap, so a crash never leaves half a file
            shutil.copyfile(path, part)
            os.replace(part, target)

    def get(self, names, folder):
        return [str(LAKE / n) for n in names]


class Bucket:
    def __init__(self, bucket, account, key, secret):
        import boto3
        from botocore.config import Config
        self.bucket, self.place = bucket, f"Cloudflare R2, bucket {bucket}"
        self.s3 = boto3.client(
            "s3", region_name="auto", aws_access_key_id=key, aws_secret_access_key=secret,
            endpoint_url=os.getenv("R2_ENDPOINT") or f"https://{account}.r2.cloudflarestorage.com",
            config=Config(retries={"max_attempts": 4, "mode": "standard"}, connect_timeout=10, read_timeout=30, max_pool_connections=16,
                          request_checksum_calculation="when_required", response_checksum_validation="when_required"))

    def ask(self, method, **args):
        """One request, with errors in plain words."""
        from botocore.exceptions import BotoCoreError, ClientError
        try:
            return getattr(self.s3, method)(Bucket=self.bucket, **args)
        except ClientError as e:
            code, status = e.response["Error"].get("Code", ""), e.response["ResponseMetadata"].get("HTTPStatusCode", 0)
            if code == "NoSuchBucket":
                raise Stop(f"R2 has no bucket called {self.bucket}. Create it with: uv run run.py --setup-cloud") from None
            if status in (400, 401, 403):
                raise Stop("R2 did not accept the keys. Check R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY in .env, "
                           f"and that they may read and write {self.bucket}.") from None
            if status == 429 or status >= 500:
                raise Offline(f"R2 is not answering properly ({code or status}).") from None
            raise Stop(f"R2 refused the request ({code or status}).") from None
        except BotoCoreError as e:
            raise Offline(f"R2 can't be reached ({type(e).__name__}).") from None

    def each(self, work, items):
        with ThreadPoolExecutor(16) as pool:
            return list(pool.map(work, items))

    def names(self, prefix):
        found, more = set(), {}
        while True:
            page = self.ask("list_objects_v2", Prefix=f"{LAKE.name}/{prefix}/", **more)
            found |= {o["Key"].removeprefix(f"{LAKE.name}/") for o in page.get("Contents", [])}
            if not page.get("IsTruncated"):
                return found
            more = {"ContinuationToken": page["NextContinuationToken"]}

    def put(self, files):
        self.each(lambda f: self.ask("put_object", Key=f"{LAKE.name}/{f[0]}", Body=f[1].read_bytes()), files.items())

    def get(self, names, folder):
        def one(name):
            path = folder / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(self.ask("get_object", Key=f"{LAKE.name}/{name}")["Body"].read())
            return str(path)
        return self.each(one, names)


def choose():
    values = [os.getenv(n, "") for n in NAMES]
    if MY_MAP or not any(values[2:]):  # the bucket is only used once its keys are filled in
        return Folder()
    missing = [n for n, v in zip(NAMES, values) if not v]
    if missing:
        raise Stop(f"To use R2, also fill in {', '.join(missing)} in .env.")
    return Bucket(*values)


STORE = choose()
