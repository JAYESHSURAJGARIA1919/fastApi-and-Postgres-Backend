from pydantic import BaseModel , Field, field_validator , model_validator , computed_field
from typing import Optional , Literal


CityType = Literal["Pune" , "Mumbai" , "Nagpur" , "Jaipur" , "Bhubneshwar" , "Delhi", "Bangalore"]

class Model(BaseModel):
    id : int | str
    name : str = Field (...)
    age : int = Field (..., gt=15 , le=65 , desc = "I am a Young boy")
    course : str = Field (min_length = 4 , max_length=50 , default = "I enrolled in any")
    city : CityType = Field(...,desc = " from where you are")
    marks : Optional[int]= None
    grade : Optional[str] =None


    @field_validator('name')
    @classmethod
    def title_name(cls , value):
      return value.title()

    @model_validator(mode='after')
    def grade(self):
      if self.marks is None:
         return "no marks"
      elif  self.marks>=90 :
            return "Congratulation"
      elif self.marks>=80:
         return "Competitive"
      else :
         return "HardWork"
      return self

    @computed_field
    @property
    def marks_check(self) -> float:
      if self.marks is None:
         return None
      return round(self.marks * 1.05 , 2)

item =Model(id=2,name='Jayesh Surajgaria' , age=20 , course='Python Developer' , 
            city="Bhubneshwar"
            , marks=86)
print(item.model_dump())

import json
with open ('student.json' , 'r') as file :
     raw = json.load(file)

for student_id , info in raw.items():
     s=Model(id=student_id , **info)
     print(s.id , s.name , s.grade , s.city)