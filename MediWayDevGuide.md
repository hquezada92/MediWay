## Mediway

A multitenancy dotnet application that allow doctors to manage patient appointments, history, prescriptions and allow medics to charge potient per appointment, send notifications when appoiments approaching and payment notification.

## Expected Features

Main features per tenant:

1. Mange patients
2. Manage Patient file
3. Appointment management
4. Patient appointment history
5. Charge patients online or send payment links (we'll see available payment platforms in El Salvador)
6. Appointments and payments notifications
7. Manage doctors for a tenant


## Per feature initial actions

## 1. Manage patients

- Create and edit basic patient information (we'll add more fields later) 
- Delete a patient (logical delete)

## 2. Manage patient file

- Create a new patient file
- Edit a patient file 
- Delete a patient file (logical delete)
- Upload documents to track patient tests and docs (pdf, word, png, jpg, jpeg)
- Tie file to a patient record

## 3. Appointments management

- Create a new appointment and assign a patient
- Register optional detail of required test for the appointment
- Upload prescriptions associated to an appoiment for a patient
- Schedule next appointment
- Send appointment notification via email
- Upload new documents and optionally make them part of the patient file
- Generate prescriptions and associate to the appointment as documentation
- Cancel appointments or re-schedule

## 4. Patient Appointment history

- View that allows to navigate a patient appointment history
- View should allow a way to also preview documentation and tests associated to appointments from the same view for the doctor to analyze
- Option to view the full detail of an appointment
- View to also see notifications per appointments history

## 5. Charge patients online or send payment links

- Generate a payment and send it to a patient
- Optional association of payment to an appoitment
- Research payment platforms in El Salvador to allow this

## 6. Appointments and payments notifications

- Manage notification types
- Configure automatically generated notification per appointment
- Initial notification types might be Prescriptions, Scheduled appointment, Appoitment date comming soon, Appoitment canceled, Payment notifications.

## 7. Manage doctors for a tenant

- Manage doctors for a tenant (this might be an admin task)
- Create account associated to a doctor or sub account associated to employee/helpers and assign roles that allow access to specific features as part of the new account creation (done by admin)

## Technical specs

1. Should be a dotnet 10 LTS solution
2. Frontend will be a separated project using angular
3. Backend should use minimal API, jwt bearer token authorization
4. Identity module that allows to create and manage users and setup a user claims that later will be used by authorization to allow certain actions on the backend and to allow and display frontend views based on the roles
5.Backend should be a modular clean architecture design using mappings, cqrs pattern, response pattern, if possible do custom implementation to avoid depend on libraries like mediatr, validations, everything that dotnet has a native implementation to use do it.
6.Use entityframework with postgresql for db
7. pretty much each feature can be a module? you can decide the best way to distribute the features and group by modules
8. documentation for the API
9. Don't forget it will be a multitenancy app, everything should be associated to a tenant, tenants management will only be done by a application admin.
10. COde will be versioned on github
11. Since its medical data and patients data security is a concern, encrypt data that should be encripted, make file uploads and management secure, security should be a priority for the application.
12.Frontend as mentioned we should use latest angular version and implement best practices that make sense for the project.
13. If doubts and for sure there will be let me know, this document is just a base guideline to develop the solution