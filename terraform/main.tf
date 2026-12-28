# The cloud part of the project: one private bucket for the data lake.
# The API token is read from CLOUDFLARE_API_TOKEN, so it is never written here or in Terraform's state.

terraform {
  required_version = ">= 1.5"
  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.30"
    }
  }
}

provider "cloudflare" {}

variable "account_id" {
  description = "Cloudflare account ID, shown on the R2 overview page"
  type        = string
}

variable "bucket" {
  description = "Name of the data lake bucket"
  type        = string
  default     = "landscape-lake"
}

resource "cloudflare_r2_bucket" "lake" {
  account_id    = var.account_id
  name          = var.bucket
  location      = "apac"
  storage_class = "Standard" # the free allowance doesn't cover Infrequent Access

  lifecycle {
    prevent_destroy = true # raw records can't be made again
  }
}

output "bucket" {
  value = cloudflare_r2_bucket.lake.name
}
