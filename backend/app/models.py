from sqlalchemy import Column, Integer, String, Float, DateTime, ForeignKey, Enum, Text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.database import Base
import enum


class UserRole(str, enum.Enum):
    admin = "admin"
    pegawai = "pegawai"
    investor = "investor"


class SaleUnit(str, enum.Enum):
    butir = "butir"
    kg = "kg"


class CashDirection(str, enum.Enum):
    masuk = "masuk"
    keluar = "keluar"


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(50), unique=True, index=True, nullable=False)
    email = Column(String(100), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    full_name = Column(String(100), nullable=False)
    role = Column(Enum(UserRole), default=UserRole.pegawai)
    is_active = Column(Integer, default=1)
    theme_color = Column(String(20), default="oranye")  # oranye | hijau | biru
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    # Relationships
    egg_productions = relationship("EggProduction", back_populates="user")
    chicken_managements = relationship("ChickenManagement", back_populates="user")
    feed_records = relationship("FeedRecord", back_populates="user")
    cost_records = relationship("CostRecord", back_populates="user")
    egg_sales = relationship("EggSale", back_populates="user")
    cash_transactions = relationship("CashTransaction", back_populates="user")
    capital_injections = relationship("CapitalInjection", back_populates="user")
    chickens = relationship("Chicken", back_populates="user")
    feedings = relationship("Feeding", back_populates="user")
    chicken_health_records = relationship("ChickenHealthRecord", back_populates="user")


class EggProduction(Base):
    __tablename__ = "egg_productions"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    date = Column(DateTime(timezone=True), nullable=False)
    total_eggs = Column(Integer, nullable=False)
    good_eggs = Column(Integer, nullable=False)
    bad_eggs = Column(Integer, default=0)
    weight_avg = Column(Float, nullable=True)  # in grams
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    # Relationships
    user = relationship("User", back_populates="egg_productions")
    details = relationship(
        "EggProductionDetail",
        back_populates="production",
        cascade="all, delete-orphan",
    )


class ChickenManagement(Base):
    __tablename__ = "chicken_managements"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    date = Column(DateTime(timezone=True), nullable=False)
    total_chickens = Column(Integer, nullable=False)
    healthy_chickens = Column(Integer, nullable=False)
    sick_chickens = Column(Integer, default=0)
    dead_chickens = Column(Integer, default=0)
    new_chickens = Column(Integer, default=0)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    # Relationships
    user = relationship("User", back_populates="chicken_managements")


class FeedRecord(Base):
    __tablename__ = "feed_records"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    date = Column(DateTime(timezone=True), nullable=False)
    feed_type = Column(String(100), nullable=False)
    quantity_kg = Column(Float, nullable=False)
    cost_per_kg = Column(Float, nullable=False)
    total_cost = Column(Float, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    # Relationships
    user = relationship("User", back_populates="feed_records")


class Feeding(Base):
    """Pemberian pakan ke ayam (konsumsi). Stok = pembelian (Biaya pakan)
    dikurangi total pemberian, per jenis pakan."""

    __tablename__ = "feedings"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    date = Column(DateTime(timezone=True), nullable=False)
    feed_type = Column(String(100), nullable=False)
    quantity_kg = Column(Float, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    # Relationships
    user = relationship("User", back_populates="feedings")


class CostRecord(Base):
    __tablename__ = "cost_records"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    date = Column(DateTime(timezone=True), nullable=False)
    category = Column(String(50), nullable=False)  # pakan, obat, operasional, lainnya
    subcategory = Column(String(100), nullable=True)  # khusus operasional: perbaikan/perawatan/pembuatan kandang
    description = Column(String(255), nullable=False)
    amount = Column(Float, nullable=False)
    # Khusus pembelian pakan: jenis + kilo + harga/kg (amount = qty * harga)
    feed_type = Column(String(100), nullable=True)
    quantity_kg = Column(Float, nullable=True)
    price_per_kg = Column(Float, nullable=True)
    notes = Column(Text, nullable=True)
    # Bukti belanja (gambar): relatif terhadap /uploads, mis. "uploads/x.jpg".
    evidence_path = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    # Relationships
    user = relationship("User", back_populates="cost_records")


class CashTransaction(Base):
    __tablename__ = "cash_transactions"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    date = Column(DateTime(timezone=True), nullable=False)
    direction = Column(Enum(CashDirection), nullable=False)  # masuk | keluar
    category = Column(String(100), nullable=False)
    description = Column(String(255), nullable=False)
    amount = Column(Float, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    # Relationships
    user = relationship("User", back_populates="cash_transactions")


class CapitalInjection(Base):
    """Catatan pemodalan: siapa pemodal, berapa modal disetor, kapan disetor.

    Setiap setoran otomatis dibuatkan kas masuk kategori 'Setoran modal' agar
    ikut saldo Keuangan; id kas tersebut disimpan untuk sinkron ubah/hapus
    (tidak dobel input). Tabel baru → dibuat otomatis oleh create_all.
    """

    __tablename__ = "capital_injections"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    date = Column(DateTime(timezone=True), nullable=False)  # kapan disetor
    pemodal = Column(String(100), nullable=False)  # siapa pemodal
    amount = Column(Float, nullable=False)  # jumlah modal disetor
    notes = Column(Text, nullable=True)
    # Bukti transfer (gambar): relatif terhadap /uploads, mis. "uploads/x.jpg".
    evidence_path = Column(String(255), nullable=True)
    # Kas masuk otomatis yang terhubung (nullable: entri lama / kas dihapus).
    cash_transaction_id = Column(
        Integer,
        ForeignKey("cash_transactions.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    # Relationships
    user = relationship("User", back_populates="capital_injections")


class Chicken(Base):
    """Register ayam per ekor. Status: aktif | sakit | mati | terjual."""

    __tablename__ = "chickens"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    code = Column(String(50), unique=True, index=True, nullable=False)
    name = Column(String(100), nullable=True)
    breed = Column(String(100), nullable=True)
    acquired_date = Column(DateTime(timezone=True), nullable=True)
    status = Column(String(20), nullable=False, default="aktif")
    photo_path = Column(String(255), nullable=True)  # relatif thd /uploads
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    # Relationships
    user = relationship("User", back_populates="chickens")
    production_details = relationship(
        "EggProductionDetail",
        back_populates="chicken",
        cascade="all, delete-orphan",
    )
    health_records = relationship("ChickenHealthRecord", back_populates="chicken")


class ChickenHealthRecord(Base):
    """Riwayat kesehatan ayam berbasis event: sakit | pengobatan | pulih | mati.

    Daftar disusun dari data terbaru (date desc, id desc). Bila event tertaut
    ke ayam di register (chicken_id), kode & nama ayam disalin sebagai snapshot
    (chicken_code/chicken_name) agar riwayat tetap terbaca walau ayam dihapus
    (FK ON DELETE SET NULL). Tabel baru → dibuat otomatis oleh create_all.
    """

    __tablename__ = "chicken_health_records"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    chicken_id = Column(
        Integer,
        ForeignKey("chickens.id", ondelete="SET NULL"),
        nullable=True,
    )
    chicken_code = Column(String(50), nullable=True)  # snapshot kode ayam
    chicken_name = Column(String(100), nullable=True)  # snapshot nama / label kandang
    date = Column(DateTime(timezone=True), nullable=False)
    event_type = Column(String(20), nullable=False)  # sakit | pengobatan | pulih | mati
    symptoms = Column(Text, nullable=True)  # gejala / keluhan
    treatment = Column(Text, nullable=True)  # tindakan / obat
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    # Relationships
    user = relationship("User", back_populates="chicken_health_records")
    chicken = relationship("Chicken", back_populates="health_records")


class EggProductionDetail(Base):
    """Rincian telur per ekor ayam dalam satu catatan produksi harian."""

    __tablename__ = "egg_production_details"

    id = Column(Integer, primary_key=True, index=True)
    production_id = Column(
        Integer, ForeignKey("egg_productions.id", ondelete="CASCADE"),
        nullable=False,
    )
    chicken_id = Column(
        Integer, ForeignKey("chickens.id", ondelete="CASCADE"),
        nullable=False,
    )
    eggs = Column(Integer, nullable=False)  # butir baik dari ayam ini

    # Relationships
    production = relationship("EggProduction", back_populates="details")
    chicken = relationship("Chicken", back_populates="production_details")


class EggSale(Base):
    __tablename__ = "egg_sales"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    date = Column(DateTime(timezone=True), nullable=False)
    unit = Column(Enum(SaleUnit), nullable=False, default=SaleUnit.butir)  # butir | kg
    quantity = Column(Float, nullable=False)  # jumlah butir atau kg
    price_per_unit = Column(Float, nullable=False)  # Rp per butir atau per kg
    total_price = Column(Float, nullable=False)  # quantity * price_per_unit (dihitung server)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    # Relationships
    user = relationship("User", back_populates="egg_sales")


class ActivityLog(Base):
    """Jejak audit: siapa berbuat apa dan kapan (untuk review admin).

    Tabel baru → dibuat otomatis oleh create_all (tanpa migrasi DDL).
    user_id null-able: login gagal tidak punya user, dan riwayat tetap
    disimpan jika user dihapus.
    """

    __tablename__ = "activity_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    username = Column(String(50), nullable=False, index=True)
    action = Column(String(100), nullable=False, index=True)
    detail = Column(Text, nullable=True)
    ip_address = Column(String(64), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
