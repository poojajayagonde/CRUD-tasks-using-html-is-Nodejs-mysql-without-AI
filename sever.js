const express = require("express");
const mysql = require("mysql2");
const cors = require("cors");
const app = express();
app.use(cors());

const app = express();
app.use(express.json);
const db = mysql.createConnection({
    post: "localhost",
    user: "root",
    password: "",
    database: "CRUD task" 
});
db.connect((error) => {
    if(error) throw error;
    console.log ("connected to mysql");
    app.post("/register",(req,res)=>{
        const  {firstName,lastName,emailId,password} = req.body;
        const insSql = "INSERT INTO USERS (firstName,lastName,emailId,password) VALUES (firstName,lastName,emailId,password)";
        db.query(insSql,[firstName, lastName, emailId, password], ( error,result)=>{
            if (error){
                console.error(error);
            return res.json({message:"database error"});
            }
            result.json({message:"user registered successfully"});
        });
    })
      app.listen (3000, ()=>{
        console.log("server running on http://localhost:3000");
    })
})


