"""Modelos ORM del dominio. Importar todo aquí para que Alembic detecte la metadata."""

from app.models.account import Account
from app.models.auth import (
    AppUser,
    AuthAttempt,
    AuthToken,
    InviteCode,
    Membership,
    PlatformSetting,
    TermsAcceptance,
    UserSession,
)
from app.models.agent import AgentAction, Conversation, LLMConfig, Message
from app.models.intelligence import IntelligenceRun, MarketReference, ScanConfig
from app.models.audit import PriceChangeLog, PromotionChangeLog
from app.models.availability import AvailabilityChangeLog
from app.models.booking import Booking
from app.models.calendar import CalendarDay, CalendarNote, MinStayChange, Rate
from app.models.event_flag import EventFlag
from app.models.event_source import EventSource
from app.models.host_fact import HostFact
from app.models.finance import FxRate, UnitFinance, UnitUtilityBill
from app.models.market import (
    Event,
    EventReport,
    MarketBand,
    MarketOccupancy,
    PointOfInterest,
    PriceSuggestion,
)
from app.models.pricing import NativeDeal, PricingRule, Promotion
from app.models.registration import GuestRegistration, RegistrationSettings
from app.models.usage import AIUsage
from app.models.public import CityScan, PublicMetric, PublicQuota, PublicReport, WaitlistEntry
from app.models.preference import AppPreference
from app.models.property import Channel, Property, UnitType
from app.models.push import PushDevice, PushNotificationLog
from app.models.secret import SecretChangeLog, SecretEntry
from app.models.sync import ChannelManagerConnection, SyncIssue, SyncRun
from app.models.webhook import WebhookEvent

__all__ = [
    "GuestRegistration",
    "RegistrationSettings",
    "MarketBand",
    "MarketOccupancy",
    "FxRate",
    "UnitFinance",
    "UnitUtilityBill",
    "EventReport",
    "CityScan",
    "PublicMetric",
    "PublicQuota",
    "PublicReport",
    "WaitlistEntry",
    "AIUsage",
    "Account",
    "AppUser",
    "TermsAcceptance",
    "AuthAttempt",
    "AuthToken",
    "InviteCode",
    "PlatformSetting",
    "Membership",
    "UserSession",
    "AppPreference",
    "PushDevice",
    "PushNotificationLog",
    "WebhookEvent",
    "Property",
    "Channel",
    "UnitType",
    "CalendarDay",
    "MinStayChange",
    "EventFlag",
    "EventSource",
    "HostFact",
    "CalendarNote",
    "Rate",
    "PricingRule",
    "Promotion",
    "NativeDeal",
    "Booking",
    "Event",
    "PriceSuggestion",
    "PriceChangeLog",
    "AvailabilityChangeLog",
    "LLMConfig",
    "Conversation",
    "Message",
    "ChannelManagerConnection",
    "SyncRun",
    "SyncIssue",
    "PromotionChangeLog",
    "AgentAction",
    "MarketReference",
    "IntelligenceRun",
    "ScanConfig",
    "PointOfInterest",
    "SecretEntry",
    "SecretChangeLog",
]
