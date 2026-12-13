import os
from typing import Literal, Optional, List
from dotenv import load_dotenv
from fastapi import FastAPI, Path, Depends, HTTPException, Query
from pydantic import (
    BaseModel,
    Field,
    computed_field,
    field_validator,
    model_validator,
    ConfigDict,
)
from sqlalchemy import create_engine, text, Column, String, Integer, asc, desc
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import DeclarativeBase, sessionmaker, Session

# 1. DATABASE SETUP
load_dotenv()
DATABASE_URL = os.getenv("DATABASE_URL")

engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    connect_args={"options": "-c lock_timeout=5000"}
)


with engine.connect() as conn:
    version = conn.execute(text("SELECT version()")).scalar()
    print(f"Connected to {version.split(',')[0]}")

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


class StudentDB(Base):
    __tablename__ = "students_record"

    id = Column(String(20), primary_key=True)
    name = Column(String(50), nullable=False)
    age = Column(Integer, nullable=False)
    course = Column(String(100), nullable=False)
    city = Column(String(50), nullable=False)
    marks = Column(Integer, nullable=False)


Base.metadata.create_all(bind=engine)
print("Table Ready")


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# 2. PYDANTIC SCHEMAS
AllowedCity = Literal[
    "Pune", "Mumbai", "Nagpur", "Indore", "Bhubneshwar", "Delhi", "Bangalore"
]


class StudentCreate(BaseModel):
    id: str = Field(..., pattern=r"^S\d{3}$", description="Format: S001, S002")
    name: str = Field(..., min_length=2, max_length=50)
    age: int = Field(..., ge=16, le=60)
    course: str = Field(..., min_length=2, max_length=100)
    city: AllowedCity
    marks: int = Field(..., ge=0, le=100)

    @field_validator("id")
    @classmethod
    def normalize_id(cls, value: str) -> str:
        return value.strip().upper()

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned.replace(" ", "").isalpha():
            raise ValueError("Name must contain only alphabetic characters.")
        return cleaned.title()

    @field_validator("course")
    @classmethod
    def format_course(cls, value: str) -> str:
        return value.strip().title()

    @model_validator(mode="after")
    def check_course_age_rule(self) -> "StudentCreate":
        if self.course == "Data Science" and self.age < 18:
            raise ValueError("Students enrolling in Data Science must be at least 18.")
        return self


class StudentUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=50)
    age: Optional[int] = Field(None, ge=16, le=60)
    course: Optional[str] = Field(None, min_length=2, max_length=100)
    city: Optional[AllowedCity] = None
    marks: Optional[int] = Field(None, ge=0, le=100)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return value
        cleaned = value.strip()
        if not cleaned.replace(" ", "").isalpha():
            raise ValueError("Name must contain only alphabetic characters.")
        return cleaned.title()

    @field_validator("course")
    @classmethod
    def format_course(cls, value: Optional[str]) -> Optional[str]:
        return value.strip().title() if value is not None else value

    @model_validator(mode="after")
    def require_at_least_one_field(self) -> "StudentUpdate":
        if not self.model_dump(exclude_unset=True):
            raise ValueError("At least one field must be provided for update.")
        return self


class StudentResponse(BaseModel):
    id: str
    name: str
    age: int
    course: str
    city: str
    marks: int

    model_config = ConfigDict(from_attributes=True)

    @computed_field
    @property
    def grade(self) -> str:
        if self.marks >= 90:
            return "A+"
        elif self.marks >= 75:
            return "A"
        elif self.marks >= 60:
            return "B"
        return "C"


# 3. FASTAPI APP & ENDPOINTS
from fastapi.middleware.cors import CORSMiddleware
app = FastAPI(title="Student Management API")
from fastapi.middleware.cors import CORSMiddleware

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5500",
        "http://localhost:5500"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/Student/{student_id}", response_model=StudentResponse)
def get_student(
    student_id: str = Path(..., description="ID of the student to fetch"),
    db: Session = Depends(get_db),
):
    student = db.get(StudentDB, student_id.upper())
    if student is None:
        raise HTTPException(
            status_code=404, detail=f"Student with ID {student_id} does not exist"
        )
    return student


@app.post("/CreateStudent", response_model=StudentResponse, status_code=201)
def post_student(student: StudentCreate, db: Session = Depends(get_db)):
    if db.get(StudentDB, student.id):
        raise HTTPException(status_code=400, detail="Student already exists")

    new_student = StudentDB(**student.model_dump())
    db.add(new_student)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="Database integrity error")

    db.refresh(new_student)
    return new_student


@app.put("/update_student/{student_id}", response_model=StudentResponse)
def update_student(
    student_update: StudentUpdate,
    student_id: str = Path(...),
    db: Session = Depends(get_db),
):
    student = db.get(StudentDB, student_id.upper())
    if student is None:
        raise HTTPException(status_code=404, detail="Student not found")

    changes = student_update.model_dump(exclude_unset=True)
    for key, value in changes.items():
        setattr(student, key, value)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="Database integrity error")

    db.refresh(student)
    return student


@app.delete("/DeleteStudent/{student_id}")
def delete_student(student_id: str = Path(...), db: Session = Depends(get_db)):
    student = db.get(StudentDB, student_id.upper())
    if student is None:
        raise HTTPException(status_code=404, detail="Student not found")

    db.delete(student)
    db.commit()
    return {"message": f"Deleted student {student_id.upper()}"}


# 4. FILTERING, SORTING & PAGINATION ENDPOINT
@app.get("/students", response_model=List[StudentResponse])
def get_all_students(
    course: Optional[str] = Query(None, description="Filter by course name"),
    city: Optional[AllowedCity] = Query(None, description="Filter by city"),
    min_marks: Optional[int] = Query(None, ge=0, le=100, description="Minimum marks"),
    sort_by: Literal["id","marks", "name", "age"] = Query("id", description="Field to sort by"),
    order: Literal["asc", "desc"] = Query("asc", description="Sort order"),
    page: int = Query(1, ge=1, description="Page number (starts at 1)"),
    limit: int = Query(10, ge=1, le=100, description="Records per page"),
    db: Session = Depends(get_db),
):
    query = db.query(StudentDB)

    # Filtering
    if course:
        query = query.filter(StudentDB.course.ilike(f"%{course.strip()}%"))
    if city:
        query = query.filter(StudentDB.city == city)
    if min_marks is not None:
        query = query.filter(StudentDB.marks >= min_marks)

    # Sorting
    sort_column = getattr(StudentDB, sort_by, StudentDB.id)
    if order == "desc":
        query = query.order_by(desc(sort_column))
    else:
        query = query.order_by(asc(sort_column))

    # Pagination
    offset = (page - 1) * limit
    students = query.offset(offset).limit(limit).all()

    return students
