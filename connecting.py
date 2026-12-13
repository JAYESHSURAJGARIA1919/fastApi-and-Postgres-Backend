import os
from dotenv import load_dotenv
from sqlalchemy import create_engine , text , Column , String , Integer
from sqlalchemy.orm import DeclarativeBase , sessionmaker

load_dotenv()
DATABASE_URL = os.getenv("DATABASE_URL")
print(DATABASE_URL)

engine = create_engine(DATABASE_URL)
with engine.connect() as conn:
    version = conn.execute(text("SELECT version()")).scalar()
    print(f"connected to {version.split(",")[0]}")

class Base (DeclarativeBase)   :
    pass
class StudentDB (Base):
    __tablename__ = "students_record"
    id= Column(String , primary_key=True)
    name = Column(String(50) , nullable=False)
    age = Column(Integer , nullable=False)
    course = Column(String , nullable=False)
    city = Column(String , nullable=False)
    marks = Column(Integer , nullable=False)

Base.metadata.create_all(bind=engine)
SessionLocal = sessionmaker(bind = engine)    
db = SessionLocal()

if db.get (StudentDB , 'S001') is None:
    db.add(StudentDB(
        id = "S001" , 
        name ="Sakasham",
        age = 19,
        course= "Java Developer",
        city = "Bhubneshwar",
        marks = 89
    ))
db.commit()    