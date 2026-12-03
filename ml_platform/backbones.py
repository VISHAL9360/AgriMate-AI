"""Modular PyTorch backbone factory enforcing explicit pretrained/offline initialization guarantees."""
from pathlib import Path
from typing import Any, Dict, Optional, Tuple
from urllib.parse import urlparse

import torch
import torch.nn as nn
import torchvision.models as tv


SUPPORTED_BACKBONES = (
    "mobilenet_v3_small",
    "mobilenet_v3_large",
    "efficientnet_b0",
    "efficientnet_b2",
    "convnext_tiny",
    "resnet50",
    "vit_b_16",
    "tiny_cnn",
)

WEIGHT_ENUM_BY_BACKBONE = {
    "mobilenet_v3_small": tv.MobileNet_V3_Small_Weights.DEFAULT,
    "mobilenet_v3_large": tv.MobileNet_V3_Large_Weights.DEFAULT,
    "efficientnet_b0": tv.EfficientNet_B0_Weights.DEFAULT,
    "efficientnet_b2": tv.EfficientNet_B2_Weights.DEFAULT,
    "convnext_tiny": tv.ConvNeXt_Tiny_Weights.DEFAULT,
    "resnet50": tv.ResNet50_Weights.DEFAULT,
    "vit_b_16": tv.ViT_B_16_Weights.DEFAULT,
}


class PretrainedWeightsUnavailableError(RuntimeError):
    """Raised when ImageNet pretrained weights were requested but are neither cached nor downloadable."""


def inspect_pretrained_cache(backbone_name: str) -> Dict[str, Any]:
    """Check whether torchvision pretrained weights for backbone_name already exist in Torch Hub cache."""
    key = backbone_name.lower()
    if key == "tiny_cnn":
        return {"backbone": key, "supports_imagenet": False, "cached": False, "cache_path": None}
    w_enum = WEIGHT_ENUM_BY_BACKBONE.get(key)
    if w_enum is None:
        return {"backbone": key, "supports_imagenet": False, "cached": False, "cache_path": None}
    filename = Path(urlparse(w_enum.url).path).name
    hub_dir = Path(torch.hub.get_dir()) / "checkpoints"
    local_file = hub_dir / filename
    return {
        "backbone": key,
        "supports_imagenet": True,
        "cached": local_file.exists(),
        "cache_path": str(local_file),
        "weights_name": str(w_enum),
    }


class _TinyConvNet(nn.Module):
    """Lightweight CPU-friendly CNN backbone for fast isolated smoke & unit tests."""

    def __init__(self, embed_dim: int = 128):
        super().__init__()
        self.features = nn.Sequential(
            nn.Conv2d(3, 24, kernel_size=3, stride=2, padding=1),
            nn.BatchNorm2d(24),
            nn.ReLU(inplace=True),
            nn.Conv2d(24, 48, kernel_size=3, stride=2, padding=1),
            nn.BatchNorm2d(48),
            nn.ReLU(inplace=True),
            nn.Conv2d(48, embed_dim, kernel_size=3, stride=2, padding=1),
            nn.BatchNorm2d(embed_dim),
            nn.ReLU(inplace=True),
            nn.AdaptiveAvgPool2d((1, 1)),
        )
        self.embed_dim = embed_dim

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return torch.flatten(self.features(x), 1)


class AgriMateVisionClassifier(nn.Module):
    """Unified classifier wrapper exposing encode(x), forward_with_features(x), and transfer-learning controls."""

    def __init__(
        self,
        backbone_name: str,
        num_classes: int,
        pretrained: bool = True,
        offline_mode: bool = False,
        dropout: float = 0.25,
    ):
        super().__init__()
        self.backbone_name = backbone_name.lower()
        self.num_classes = int(num_classes)
        self.embed_dim = 128
        self.pretrained_requested = bool(pretrained)
        self.offline_mode = bool(offline_mode)

        if self.backbone_name not in SUPPORTED_BACKBONES:
            raise ValueError(f"Unsupported backbone '{backbone_name}'. Valid choices: {SUPPORTED_BACKBONES}")

        if self.backbone_name == "tiny_cnn":
            self.feature_extractor = _TinyConvNet(embed_dim=128)
            self.embed_dim = 128
            self.initialization_mode = "tiny_cnn_scratch"
        else:
            cache_info = inspect_pretrained_cache(self.backbone_name)
            if pretrained and offline_mode and not cache_info["cached"]:
                raise PretrainedWeightsUnavailableError(
                    f"Pretrained weights for '{self.backbone_name}' not cached at '{cache_info['cache_path']}' "
                    "while offline_mode=True. Cache weights first or explicitly request pretrained=False."
                )

            w_enum = WEIGHT_ENUM_BY_BACKBONE[self.backbone_name] if pretrained else None
            try:
                base, in_feats = self._build_tv_backbone(self.backbone_name, w_enum)
            except Exception as exc:
                if pretrained:
                    raise PretrainedWeightsUnavailableError(
                        f"Failed to load pretrained ImageNet weights for '{self.backbone_name}': {exc}. "
                        "Refusing silent fallback to random weights."
                    ) from exc
                raise

            self.feature_extractor = base
            self.embed_dim = in_feats
            if not pretrained:
                self.initialization_mode = "explicit_offline_random_init" if offline_mode else "explicit_random_init"
            elif cache_info["cached"]:
                self.initialization_mode = "imagenet_pretrained_cached"
            else:
                self.initialization_mode = "imagenet_pretrained_downloaded"

        self.head = nn.Sequential(
            nn.Dropout(p=dropout),
            nn.Linear(self.embed_dim, self.num_classes),
        )

    @staticmethod
    def _build_tv_backbone(name: str, weights: Optional[Any]) -> Tuple[nn.Module, int]:
        builders = {
            "mobilenet_v3_small": (tv.mobilenet_v3_small, "classifier"),
            "mobilenet_v3_large": (tv.mobilenet_v3_large, "classifier"),
            "efficientnet_b0": (tv.efficientnet_b0, "classifier"),
            "efficientnet_b2": (tv.efficientnet_b2, "classifier"),
            "convnext_tiny": (tv.convnext_tiny, "classifier"),
            "resnet50": (tv.resnet50, "fc"),
            "vit_b_16": (tv.vit_b_16, "heads"),
        }
        fn, head_attr = builders[name]
        base = fn(weights=weights)
        if head_attr == "classifier":
            in_feats = base.classifier[-1].in_features
            base.classifier[-1] = nn.Identity()
        elif head_attr == "fc":
            in_feats = base.fc.in_features
            base.fc = nn.Identity()
        else:
            in_feats = base.heads.head.in_features
            base.heads.head = nn.Identity()
        return base, in_feats

    def encode(self, x: torch.Tensor) -> torch.Tensor:
        return self.feature_extractor(x)

    def forward_with_features(self, x: torch.Tensor) -> Tuple[torch.Tensor, torch.Tensor]:
        feats = self.feature_extractor(x)
        logits = self.head(feats)
        return logits, feats

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        logits, _ = self.forward_with_features(x)
        return logits

    def freeze_backbone(self) -> None:
        for p in self.feature_extractor.parameters():
            p.requires_grad = False
        for p in self.head.parameters():
            p.requires_grad = True

    def unfreeze_tail(self, tail_fraction: float = 0.35) -> None:
        params = list(self.feature_extractor.parameters())
        cutoff = max(0, int(len(params) * (1.0 - tail_fraction)))
        for idx, p in enumerate(params):
            p.requires_grad = idx >= cutoff
        for p in self.head.parameters():
            p.requires_grad = True

    def model_stats(self, weights_path: Path | None = None) -> Dict[str, Any]:
        total_params = sum(p.numel() for p in self.parameters())
        trainable_params = sum(p.numel() for p in self.parameters() if p.requires_grad)
        size_mb = (
            round(weights_path.stat().st_size / (1024 * 1024), 3)
            if weights_path and weights_path.exists()
            else round((total_params * 4) / (1024 * 1024), 3)
        )
        return {
            "total_params": total_params,
            "trainable_params": trainable_params,
            "estimated_fp32_size_mb": size_mb,
            "initialization_mode": self.initialization_mode,
        }


def build_backbone_classifier(
    backbone_name: str,
    num_classes: int,
    pretrained: bool = True,
    offline_mode: bool = False,
) -> AgriMateVisionClassifier:
    """Create unified AgriMate classifier without silent random fallback if pretrained=True fails."""
    return AgriMateVisionClassifier(
        backbone_name=backbone_name,
        num_classes=num_classes,
        pretrained=pretrained,
        offline_mode=offline_mode,
    )
